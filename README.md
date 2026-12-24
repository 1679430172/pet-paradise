# 班级宠物乐园（pet-paradise）

面向班级场景的“学生养宠 + 教师管理 + 任务积分”Web 应用。前端使用 Vue 3、TypeScript、Vite 和 Pinia，数据、RPC、RLS 与文件存储使用 Supabase。

全新环境按第四节初始化数据库。已有环境按下文的说明升级节日祝福或识字探险。

## 一、功能概览

- 学生、教师、管理员三类角色
- 多宠物领养、喂养、等级和形态成长
- 成长日记、点赞、任务奖励与积分收支
- 本周成长榜、课堂大屏和奖励撤销
- 商城装扮、旅行、旅行券、明信片与历史快照
- 自主照片打卡、教师审核和定时清理
- 识字探险，支持 13 课共 143 个汉字的点读、抽认、复习和 A4 字卡打印
- 班级功能开关、多类型公告、节日礼物与课堂祝福

### 已有环境升级节日祝福

1. 确认已具备照片打卡会话、公告起止时间、班级受众及已读回执。旧库缺少相关公告功能时，依次补执行 [公告范围](./supabase-migration-announcement-audience.sql)、[定时开始](./supabase-migration-announcement-start-time.sql)、[登录日志](./supabase-migration-login-logs.sql)、[公告已读](./supabase-migration-announcement-reads.sql) 中尚未执行的脚本。
2. 在 Supabase SQL Editor 执行 [节日祝福迁移](./supabase-migration-festivals.sql)，随即部署新版前端。迁移保留旧公告，关闭客户端直接新增和修改公告的权限，旧版管理页面将无法发布。无需重跑基础库脚本。
3. 管理员退出后重新登录，在「公告管理 → 庆祝 → 节日页面」选择「午夜圣诞树」。填写标题和祝福语，建议指定结束时间。先预览，再选择班级、接收对象和展示方式，点击「新增公告」。可从历史记录关闭或重新启用未过期的公告。没有选择节日页面时，仍发布普通文字庆祝。
4. 学生在宠物卡上拆礼物，老师在「班级总览」或「学生宠物 → 课堂大屏」打开。师生登录需要第五节的 `photo-checkins` 会话服务，无需给班级开启照片打卡功能。若刚部署该服务，师生也需重新登录。

「首次提醒并保留入口」在普通公告结束后提醒一次，课堂大屏始终手动打开。「晚点再看」只记提醒，祝福页加载完成才记已读。管理员预览不产生回执。「仅显示入口」不主动提醒。回到页面或切回前台时刷新，前台同时按服务器排期更新，每分钟重新检查手动启停。只在启用时间内保留入口。

新增节日只需放入 `public/festivals/节日标识/index.html` 并重新构建部署，详见[编写新的祝福页](./docs/festivals.md)。

### 已有环境升级识字探险

已有 `tenant_features` 表的项目，在 Supabase SQL Editor 执行一次 [`supabase-migration-hanzi.sql`](./supabase-migration-hanzi.sql)，然后部署新版前端。全新环境跳过此步。迁移保留其他功能的开关状态，识字探险默认关闭。

管理员在「班级管理 → 管理 → 增值功能」按班级打开「识字探险」。老师从侧栏进入，学生从宠物首页进入。朗读使用浏览器的普通话语音，待复习字表按账号保存在当前浏览器。打印范围跟随课程选择，每页最多 12 张字卡。

## 二、仓库结构

```text
src/                              Vue 前端
public/assets/                    宠物、商城和旅行素材
public/festivals/                 独立节日祝福页
supabase-schema.sql               新库基础表及函数
supabase-migration-*.sql          各功能升级脚本
supabase/functions/photo-checkins 照片打卡 Edge Function
scripts/                          本地验证脚本
certs/                            Docker HTTPS 证书目录
Dockerfile                        前端构建和 Nginx 镜像
docker-compose.yml                Docker 部署配置
nginx.conf                        HTTPS、SPA 和健康检查配置
.github/workflows/deploy.yml      GitHub Pages 工作流
```

## 三、部署前准备

需要 Node.js 20/22、一个全新的 Supabase 项目，以及按部署方式选择的 Supabase CLI、Docker、域名和证书。

复制 `.env.example` 为 `.env`，填写：

```env
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-key>
APP_PORT=80
HTTPS_PORT=443
```

Supabase URL 和 anon key 可在 Dashboard → Project Settings → API 获取。`VITE_` 变量会在构建时写入静态文件，修改后必须重新构建。

## 四、初始化 Supabase

1. 打开新 Supabase 项目的 SQL Editor。
2. 复制 [`supabase-schema.sql`](./supabase-schema.sql) 的全部内容。
3. 整段执行一次并确认没有错误。
4. 按顺序执行 [登录日志](./supabase-migration-login-logs.sql)、[公告已读](./supabase-migration-announcement-reads.sql)、[节日祝福](./supabase-migration-festivals.sql) 三份脚本。

该脚本会创建当前项目需要的表、索引、函数、触发器、RLS 策略、Storage bucket、基础配置和默认管理员。

执行后可做基础检查：

```sql
select table_name from information_schema.tables
where table_schema = 'public' order by table_name;

select routine_name from information_schema.routines
where routine_schema = 'public' order by routine_name;

select tablename, policyname, cmd from pg_policies
where schemaname = 'public' order by tablename, policyname;
```

默认管理员为 `admin / 147258369lss`。当前管理页面不能修改管理员自己的密码，因此正式开放服务前，必须在 SQL Editor 将管理员密码更新为新密码的摘要；不要长期使用默认密码。摘要算法与前端一致：`SHA-256(新密码 + 'pet-paradise-salt')`。

```sql
update profiles
set password = '<上面算法生成的 SHA-256 十六进制摘要>'
where username = 'admin' and role = 'teacher' and is_admin = true;
```

## 五、部署照片打卡 Edge Function

照片打卡表和私有 bucket 已包含在完整 SQL 中，但上传、审核和清理还依赖 Edge Function。

```bash
supabase login
supabase secrets set PHOTO_CHECKIN_CLEANUP_SECRET=<至少32字节的随机密钥> --project-ref <project-ref>
supabase functions deploy photo-checkins --project-ref <project-ref>
```

`supabase/config.toml` 已为该函数关闭平台 JWT 校验，因为项目使用自定义账号会话；函数内部仍会校验自己的会话令牌。`SUPABASE_URL` 和 `SUPABASE_SERVICE_ROLE_KEY` 使用 Supabase 运行环境提供的服务端变量，不能放进前端 `.env`。

### 可选：每天自动清理

先在 Supabase Vault 创建：

- `photo_checkins_project_url`：`https://<project-ref>.supabase.co`
- `photo_checkins_cleanup_secret`：与 Function Secret 相同的密钥

然后在 SQL Editor 执行以下环境专属配置：

```sql
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

do $$
begin
  if not exists (select 1 from vault.decrypted_secrets where name='photo_checkins_project_url')
     or not exists (select 1 from vault.decrypted_secrets where name='photo_checkins_cleanup_secret') then
    raise exception '请先在 Vault 配置照片清理的项目地址和密钥';
  end if;
end $$;

select cron.schedule(
  'photo-checkins-daily-cleanup', '0 19 * * *',
  $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name='photo_checkins_project_url' limit 1) || '/functions/v1/photo-checkins',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cleanup-secret', (select decrypted_secret from vault.decrypted_secrets where name='photo_checkins_cleanup_secret' limit 1)
      ),
      body := '{"action":"cleanup"}'::jsonb,
      timeout_milliseconds := 120000
    );
  $job$
);
```

`0 19 * * *` 是 UTC 19:00，即北京时间次日 03:00。调度成功只表示请求会发出，还应检查 Edge Function 日志、Storage 对象和 `net._http_response`。

## 六、本地运行

```bash
npm ci
npm run dev
```

生产构建与预览：

```bash
npm run build
npm run preview
```

至少验证管理员登录和创建教师、教师创建学生和发奖、学生领养和喂养，以及照片上传和审核。构建成功不代表 Supabase、Storage、Edge Function 或浏览器业务流程已经可用。

## 七、Docker + Nginx 部署

将 Nginx 格式证书放到：

```text
certs/fullchain.crt   # 证书包中的 *_bundle.crt
certs/private.key     # 证书包中的 *.key
```

证书和私钥已被 Git 忽略。Linux 主机执行：

```bash
chmod 600 certs/private.key
chmod 644 certs/fullchain.crt
docker compose up -d --build
```

检查容器、日志、HTTP 和 HTTPS：

```bash
docker compose ps
docker compose logs --tail=100 pet-paradise
curl -I http://127.0.0.1/healthz
curl -I http://127.0.0.1
curl -Ik https://127.0.0.1/healthz
```

`nginx.conf` 当前还包含 `13.231.205.217` 的 Let's Encrypt 证书路径。部署前确认目标主机存在：

```text
/etc/letsencrypt/live/13.231.205.217/fullchain.pem
/etc/letsencrypt/live/13.231.205.217/privkey.pem
```

目标服务器或 IP 不同时，应先修改对应的 Nginx server 配置。容器显示 `healthy` 只证明容器内健康端点正常，不代表公网 DNS、HTTPS 证书或 Supabase 请求正常。

后续更新：

```bash
git pull
docker compose up -d --build
docker compose ps
docker compose logs --tail=100 pet-paradise
curl -I http://127.0.0.1/healthz
```

### Docker 同源 Supabase 转发

Docker 构建默认设置 `VITE_SUPABASE_PROXY_PATH=/supabase`，优先于
`VITE_SUPABASE_URL`。浏览器使用当前访问地址，因此域名和 IP 两个 HTTPS
入口都会请求各自的 `/supabase/rest/v1/...`，由 Nginx 转发到云端。
现有 `.env` 中的 Supabase URL 和公开 API Key 可以保留，无须迁移数据。
此配置不改变未设置代理路径的本地开发和 GitHub Pages 构建。

代理配置在 `nginx/supabase-proxy.conf`，两个 HTTPS server 共用；更换
Supabase 项目时必须同步修改这里的上游域名、Host、TLS 名称和前端公开 Key。
不要使用 service role key。当前配置用于 REST、RPC、Storage API 和云函数，
不包含 Realtime WebSocket。数据库中已有的照片完整 URL 和云函数返回的
签名 URL 仍可能直连 Supabase，并不会自动改写。

将更新文件同步到服务器后，在项目目录构建并先验证 Nginx：

```bash
docker compose build pet-paradise
docker compose run --rm --no-deps pet-paradise nginx -t
```

仅当检查成功后执行：

```bash
docker compose up -d --no-deps pet-paradise
docker compose ps
curl -sS -o /dev/null -w 'HTTP=%{http_code} total=%{time_total}s\n' https://13.231.205.217/supabase/rest/v1/
curl -sS -o /dev/null -w 'HTTP=%{http_code} total=%{time_total}s\n' https://xn--wxwv19g.xn--6qq986b3xl/supabase/rest/v1/
```

不携带 API Key 的两次检查应返回 401；它们仅验证代理连通性。
随后刷新浏览器并实际登录，在 Network 确认请求使用当前网站的
`/supabase/rest/v1/profiles`，再验证学生列表、加分及排行榜。
请勿分享完整登录请求 URL（查询参数包含密码哈希）。代理关闭常规访问日志，
但排查错误日志时仍应按敏感数据处理。容器健康检查不代表代理或登录成功。
配置和前端变量都打包在镜像中，仅重启旧容器不生效。

## 八、GitHub Pages

`.github/workflows/deploy.yml` 会在代码推送到 `master` 后发布 GitHub Pages。当前工作流没有注入 Supabase Secrets，会使用 `src/lib/supabase.ts` 的回退配置。要连接其他 Supabase 项目，应先在 GitHub Actions 中显式传入 `VITE_SUPABASE_URL` 和 `VITE_SUPABASE_ANON_KEY`。

### 启用后台登录日志

1. 在 Supabase SQL Editor 执行 `supabase-migration-login-logs.sql`。新版登录依赖其中的 RPC，先迁移数据库，再发布前端。
2. 从 `public.profiles` 中查找管理员的 `id`（`role = 'teacher'` 且 `is_admin = true`）。在 Supabase 的 Authentication → Users 中创建用户，邮箱填写 `<管理员资料id>@admin.pet-paradise.example`，密码使用该管理员当前的站点登录密码，并确认此用户。若仍使用初始密码，先更换为唯一的强密码。记录新建的 Auth 用户 UID，并执行下面的授权 SQL。管理员密码变更时，同步更新 Auth 用户密码。

   ```sql
   INSERT INTO pet_login_audit.administrators (auth_user_id)
   VALUES ('<Auth 用户 UID>'::uuid)
   ON CONFLICT DO NOTHING;
   ```

3. 若已配置 `LOGIN_LOG_PROXY_SECRET`，沿用现有密钥。首次配置时运行 `openssl rand -hex 32`，将生成的密钥填入 Compose `.env` 的 `LOGIN_LOG_PROXY_SECRET` 和下面 SQL 的占位符。

   ```sql
   INSERT INTO pet_login_audit.configuration (name, secret_hash)
   VALUES ('proxy', sha256(convert_to('<代理密钥>', 'UTF8')))
   ON CONFLICT (name) DO UPDATE SET secret_hash = EXCLUDED.secret_hash;
   ```

4. 执行 `docker compose up -d --build`。分别通过站点域名和服务器 IP 重新登录，在「公告管理」下方打开「登录日志」，核对客户端 IP 和访问地址。通过 GitHub Pages 等方式直连 Supabase 时，客户端 IP 显示「未获取」。

日志从启用后开始记录成功的密码登录，按北京时间显示。地址保留协议、域名或 IP、端口和页面路由，省略查询参数。

## 九、核心规则与安全边界

- 项目使用自定义用户名密码，登录日志查询使用独立的 Supabase Auth 管理员授权。
- 学生账号在同一教师班级内不能重名，不同班级可以重名。
- 徽章属于账号，多个宠物共享账号徽章。
- 每只宠物独立旅行；旅行券、装扮和明信片收藏归学生账号共享。
- 宠物旅行时暂停饱食度衰减，归来后继续计算。
- 普通公告按登录会话展示，节日邀请按账号和公告记录提醒。管理员发布、启停及查看历史使用管理员公告会话，查看已读名单仍需要登录日志的 Supabase Auth 授权。
- 照片打卡使用私有 Storage 和短时签名 URL；service role key 只能存在于 Edge Function。
- 当前自定义认证不是完整的服务端身份体系。正式收集学生私密照片前，应评估迁移 Supabase Auth 或可信后端并收紧旧业务表权限。

## 十、宠物素材

每个宠物种类使用 20 张等级图：

```text
public/assets/pets/<species>/Lv_01.png
...
public/assets/pets/<species>/Lv_20.png
```

新增种类时同步修改 `src/lib/constants.ts` 的 `PET_SPECIES` 和 `PET_SPECIES_LABELS`。图片必须位于 `public/`，否则 `/assets/...` 的运行时路径无法读取。

## 十一、最终验收

- `supabase-schema.sql` 在目标新项目完整执行成功
- 表、函数、RLS 和 Storage bucket 已检查
- 照片打卡 Edge Function 已完成真实上传和审核验证
- 如启用定时清理，Cron 请求和实际对象删除均已验证
- `.env` 指向正确项目，并已重新构建
- 本地构建或 Docker 镜像构建成功
- HTTP、HTTPS、域名和证书分别通过检查
- 管理员、教师、学生的核心流程均完成浏览器验证
