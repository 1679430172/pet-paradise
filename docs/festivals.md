# 编写新的祝福页

## 让管理员能选到你的页面

1. 在 `public/festivals/` 下新建文件夹，例如 `new-year`。文件夹名为固定标识，使用小写英文字母或数字开头，可含短横线和下划线，最长 64 个字符。同一页面可以发布多次，已有活动期间请保留原目录名。
2. 把自己的独立网页命名为 `index.html` 放进去，填写网页的 `<title>`，其余图片和样式用相对路径引用。可以参考[午夜圣诞树](../public/festivals/christmas/index.html)。
3. 本地重新启动 Vite，线上重新构建并部署前端。后台「公告管理 → 庆祝 → 节日页面」会自动列出它。无需修改 Vue、路由或数据库，也无需往公告正文粘贴网页代码。
4. 在管理员端先预览，检查手机竖屏、课堂横屏和较长的祝福语。设置对象和起止时间后再发布。同一页面下一年可直接再次选择，新公告可独立提醒。

## 页面如何显示收件人和祝福语

一个普通的静态页面就能打开。要展示个性化祝福，可在页面中加入以下内容，或将相同逻辑接入自己的程序。

```html
<h2 id="recipient"></h2>
<p id="wish" style="white-space: pre-wrap; overflow-wrap: anywhere"></p>
<script>
  const params = new URLSearchParams(location.hash.slice(1))
  document.getElementById('recipient').textContent = params.get('recipient') || '致亲爱的你'
  document.getElementById('wish').textContent = params.get('wish') || '新年快乐！'
</script>
```

称呼最多 60 字，祝福语最多 220 字。学生端传入「致小明和团团」这样的称呼，老师端使用班级名。参数通过网址片段传入，不参与静态资源请求。始终按纯文本处理，避免使用 `innerHTML`。页面文件是公开静态资源，请勿把学生资料、密钥或私人照片写入文件。班级和时间限制适用于应用里的公告内容及入口。

## 可选设置

需要自定义名称、图标、默认文案或课堂按钮时，在同一目录增加 `festival.json`。配置 `title`（最多 50 字）和 `wish`（最多 220 字）后，管理员选中页面时会自动填入默认标题和祝福语，发布前仍可编辑。

```json
{
  "name": "新年烟花",
  "icon": "🎆",
  "title": "新年第一份礼物",
  "wish": "愿你在新的一年里，每天都有小小的惊喜。",
  "classAction": "为全班点亮新年烟花"
}
```

没有配置时，名称按网页标题、目录名依次选用，默认图标为 🎁。项目在用户点击时才加载页面。页面运行在只允许脚本的沙箱内，不能依赖主站登录状态、浏览器存储、摄像头或麦克风。优先使用自带资源，普通脚本可以使用内联方式。需要跨域读取的资源应在沙箱里单独测试。

默认在页面触发 `load` 后记录已读。若资源需要异步初始化，可以在配置中增加 `"waitForReady": true`，并在初始化成功后发送以下消息。等待超过 20 秒时，应用会显示文字祝福和重试按钮。

```js
window.parent.postMessage({ type: 'pet-festival-ready' }, '*')
```

外层始终有「返回」按钮。页面内需要自定义关闭按钮或 Esc 快捷键时，可发送 `window.parent.postMessage({ type: 'pet-festival-close' }, '*')`。不要在消息中传递用户信息。退出时外层会销毁整个页面。

## 本地验证

- 执行 `npm run build`。本地测试可以通过 `npm run preview -- --host 127.0.0.1 --port 5196` 启动构建版本。
- 安装 Playwright 和 Chrome 的测试环境可执行 `node scripts/test-festivals-ui.mjs`。脚本使用本地模拟数据，可通过 `PLAYWRIGHT_MODULE` 指定 Playwright 入口文件。
- 安装 `@electric-sql/pglite` 的测试环境可执行 `node scripts/test-festivals-db.mjs`。可通过 `PGLITE_MODULE` 指定模块入口文件。测试在内存中初始化数据库并验证迁移，未连接线上项目。
