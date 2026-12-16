/**
 * lab 页面的入口：挂一个 Vue 应用。
 *
 * 这一层只做三件事：装配 Vue、接上路由、引入全局样式。页面本身在 `App.vue` 与
 * `components/` 里，状态在 `composables/useLab.ts` 里，绘制与算法在 `render/`、`data/` 里——
 * 这里不写任何业务逻辑。
 */

import { createApp } from 'vue'
import App from './App.vue'
import { router } from './router'
import './lab.css'

createApp(App).use(router).mount('#app')
