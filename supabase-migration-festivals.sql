-- 现有项目先确保已执行公告受众、定时开始及已读回执迁移，并已部署照片打卡会话。
-- 新项目按 supabase-schema.sql 顶部的顺序执行。迁移后管理员需重新登录一次。
BEGIN;

ALTER TABLE public.announcements
  ADD COLUMN IF NOT EXISTS festival_key text,
  ADD COLUMN IF NOT EXISTS display_mode text NOT NULL DEFAULT 'invite';
ALTER TABLE public.announcements DROP CONSTRAINT IF EXISTS announcements_festival_config;
ALTER TABLE public.announcements ADD CONSTRAINT announcements_festival_config CHECK (
  (festival_key IS NULL AND display_mode = 'invite') OR
  (festival_key IS NOT NULL AND festival_key ~ '^[a-z0-9][a-z0-9_-]{0,63}$'
    AND type = 'celebration' AND char_length(content) BETWEEN 1 AND 220
    AND display_mode IN ('invite', 'entry'))
);

-- 旧版客户端继续从表读取普通公告。节日、管理历史及所有写操作改走下方 RPC。
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "允许创建公告" ON public.announcements;
DROP POLICY IF EXISTS "允许修改公告" ON public.announcements;
DROP POLICY IF EXISTS "仅公开普通公告" ON public.announcements;
CREATE POLICY "仅公开普通公告" ON public.announcements AS RESTRICTIVE
  FOR SELECT TO anon, authenticated USING (festival_key IS NULL);
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.announcements FROM PUBLIC, anon, authenticated;

-- 在原有班级政策之上禁止客户端自行授予管理员身份或改写已有管理员。
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "禁止创建管理员" ON public.profiles;
DROP POLICY IF EXISTS "禁止修改管理员" ON public.profiles;
DROP POLICY IF EXISTS "禁止删除管理员" ON public.profiles;
CREATE POLICY "禁止创建管理员" ON public.profiles AS RESTRICTIVE
  FOR INSERT TO anon, authenticated WITH CHECK (NOT is_admin);
CREATE POLICY "禁止修改管理员" ON public.profiles AS RESTRICTIVE
  FOR UPDATE TO anon, authenticated USING (NOT is_admin) WITH CHECK (NOT is_admin);
CREATE POLICY "禁止删除管理员" ON public.profiles AS RESTRICTIVE
  FOR DELETE TO anon, authenticated USING (NOT is_admin);
REVOKE TRUNCATE ON public.profiles FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.announcement_admin_sessions (
  token_hash text PRIMARY KEY,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  password_hash text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS public.festival_reminders (
  announcement_id uuid NOT NULL REFERENCES public.announcements(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reminded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (announcement_id, account_id)
);
ALTER TABLE public.announcement_admin_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.festival_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.announcement_admin_sessions, public.festival_reminders
  FROM PUBLIC, anon, authenticated;

-- 管理员不持有师生的打卡会话，且登录日志查看权限是独立的。
-- 沿用现有登录频率限制与密码校验方式。不要将 profiles 中的旧密码摘要用作登录凭证。
CREATE OR REPLACE FUNCTION public.start_announcement_admin_session(p_admin_id uuid, p_password text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  verified_hash text;
  token text;
BEGIN
  IF coalesce(p_password, '') = '' OR NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = p_admin_id AND role = 'teacher' AND is_admin
  ) THEN RETURN NULL; END IF;
  IF NOT public.photo_checkin_login_attempt(p_admin_id) THEN RETURN NULL; END IF;

  SELECT password INTO verified_hash FROM public.profiles
  WHERE id = p_admin_id AND role = 'teacher' AND is_admin
    AND password = encode(sha256(convert_to(p_password || 'pet-paradise-salt', 'UTF8')), 'hex');
  IF NOT FOUND THEN RETURN NULL; END IF;

  DELETE FROM public.photo_checkin_login_limits WHERE profile_id = p_admin_id;
  DELETE FROM public.announcement_admin_sessions WHERE expires_at <= now();
  token := gen_random_uuid()::text || gen_random_uuid()::text;
  INSERT INTO public.announcement_admin_sessions (token_hash, profile_id, password_hash, expires_at)
  VALUES (encode(sha256(convert_to(token, 'UTF8')), 'hex'), p_admin_id, verified_hash, now() + interval '30 minutes');
  RETURN token;
END;
$$;

CREATE OR REPLACE FUNCTION public.refresh_announcement_admin_session(p_session_token text, p_logout boolean DEFAULT false)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  token_digest text := encode(sha256(convert_to(p_session_token, 'UTF8')), 'hex');
BEGIN
  IF p_logout THEN
    DELETE FROM public.announcement_admin_sessions WHERE token_hash = token_digest;
  ELSE
    UPDATE public.announcement_admin_sessions s SET expires_at = now() + interval '30 minutes'
    FROM public.profiles p
    WHERE s.token_hash = token_digest AND s.expires_at > now()
      AND p.id = s.profile_id AND p.password = s.password_hash AND p.role = 'teacher' AND p.is_admin;
  END IF;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_announcement_history(p_session_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.refresh_announcement_admin_session(p_session_token) THEN
    RAISE EXCEPTION '请重新登录管理员账号' USING ERRCODE = '42501';
  END IF;
  RETURN (
    SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.created_at DESC, a.id DESC), '[]'::jsonb)
    FROM (SELECT * FROM public.announcements ORDER BY created_at DESC, id DESC LIMIT 30) a
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.publish_announcement(p_session_token text, p_announcement jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  draft public.announcements;
  saved public.announcements;
BEGIN
  IF NOT public.refresh_announcement_admin_session(p_session_token) THEN
    RAISE EXCEPTION '请重新登录管理员账号' USING ERRCODE = '42501';
  END IF;
  draft := jsonb_populate_record(NULL::public.announcements, p_announcement);
  IF coalesce(btrim(draft.title), '') = '' OR coalesce(btrim(draft.content), '') = '' THEN
    RAISE EXCEPTION '请填写公告标题和内容';
  END IF;
  IF draft.end_at <= now() THEN RAISE EXCEPTION '结束时间必须晚于当前时间'; END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(draft.target_class_ids) AS target(id)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.id = target.id AND p.role = 'teacher' AND NOT p.is_admin
    )
  ) THEN RAISE EXCEPTION '所选班级已不可用'; END IF;

  INSERT INTO public.announcements (
    enabled, type, title, content, start_at, end_at, target_class_ids, teachers_only, festival_key, display_mode
  ) VALUES (
    coalesce(draft.enabled, true), coalesce(draft.type, 'notice'), btrim(draft.title), btrim(draft.content),
    draft.start_at, draft.end_at, draft.target_class_ids, coalesce(draft.teachers_only, false),
    draft.festival_key, coalesce(draft.display_mode, 'invite')
  ) RETURNING * INTO saved;
  RETURN to_jsonb(saved);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_announcement_enabled(p_session_token text, p_announcement_id uuid, p_enabled boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  saved public.announcements;
BEGIN
  IF NOT public.refresh_announcement_admin_session(p_session_token) THEN
    RAISE EXCEPTION '请重新登录管理员账号' USING ERRCODE = '42501';
  END IF;
  UPDATE public.announcements SET enabled = p_enabled
  WHERE id = p_announcement_id AND (NOT p_enabled OR end_at IS NULL OR end_at > now())
  RETURNING * INTO saved;
  IF NOT FOUND THEN RAISE EXCEPTION '公告不存在或已到期'; END IF;
  RETURN to_jsonb(saved);
END;
$$;

-- 查询和标记提醒共用同一套受众与时间判断。此函数仅供下方两个 RPC 内部调用。
CREATE OR REPLACE FUNCTION public.scheduled_festivals_for_session(p_session_token text)
RETURNS TABLE (account_id uuid, announcement_id uuid, active boolean)
LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT p.id, a.id, a.start_at IS NULL OR a.start_at <= now()
  FROM public.photo_checkin_sessions s
  JOIN public.profiles p ON p.id = s.profile_id AND p.password = s.password_hash
  CROSS JOIN public.announcements a
  WHERE s.token_hash = encode(sha256(convert_to(p_session_token, 'UTF8')), 'hex')
    AND s.expires_at > now() AND p.role IN ('teacher', 'student') AND NOT p.is_admin
    AND a.enabled AND a.festival_key IS NOT NULL AND (a.end_at IS NULL OR a.end_at > now())
    AND (NOT a.teachers_only OR p.role = 'teacher')
    AND (a.target_class_ids IS NULL
      OR (CASE WHEN p.role = 'teacher' THEN p.id ELSE p.teacher_id END) = ANY(a.target_class_ids));
$$;
REVOKE ALL ON FUNCTION public.scheduled_festivals_for_session(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_active_festivals(p_session_token text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'server_now', now(),
    'next_change_at', min(CASE WHEN f.active THEN a.end_at ELSE a.start_at END),
    'items', coalesce(jsonb_agg(
      to_jsonb(a) || jsonb_build_object('is_read', r.read_at IS NOT NULL, 'is_reminded', m.reminded_at IS NOT NULL)
      ORDER BY a.created_at DESC, a.id DESC
    ) FILTER (WHERE f.active), '[]'::jsonb)
  )
  FROM public.scheduled_festivals_for_session(p_session_token) f
  JOIN public.announcements a ON a.id = f.announcement_id
  LEFT JOIN public.announcement_reads r USING (announcement_id, account_id)
  LEFT JOIN public.festival_reminders m USING (announcement_id, account_id);
$$;

-- 提醒与打开分开记录。原 confirm_announcement_read 仅用于用户真正查看公告时。
CREATE OR REPLACE FUNCTION public.mark_festival_reminded(p_session_token text, p_announcement_id uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  WITH eligible AS (
    SELECT announcement_id, account_id FROM public.scheduled_festivals_for_session(p_session_token) f
    JOIN public.announcements a ON a.id = f.announcement_id
    WHERE f.announcement_id = p_announcement_id AND f.active AND a.display_mode = 'invite'
  ), recorded AS (
    INSERT INTO public.festival_reminders (announcement_id, account_id)
    SELECT announcement_id, account_id FROM eligible
    ON CONFLICT DO NOTHING
  )
  SELECT EXISTS (SELECT 1 FROM eligible);
$$;

REVOKE ALL ON FUNCTION public.start_announcement_admin_session(uuid, text),
  public.refresh_announcement_admin_session(text, boolean), public.get_announcement_history(text),
  public.publish_announcement(text, jsonb), public.set_announcement_enabled(text, uuid, boolean),
  public.get_active_festivals(text), public.mark_festival_reminded(text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_announcement_admin_session(uuid, text),
  public.refresh_announcement_admin_session(text, boolean), public.get_announcement_history(text),
  public.publish_announcement(text, jsonb), public.set_announcement_enabled(text, uuid, boolean),
  public.get_active_festivals(text), public.mark_festival_reminded(text, uuid)
  TO anon, authenticated;

COMMIT;
