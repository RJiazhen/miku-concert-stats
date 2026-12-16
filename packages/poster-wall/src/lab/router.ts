/**
 * lab 的路由：右侧栏有两个视图。
 *
 * - `/`：参数面板（调旋钮，画布实时跟着变）
 * - `/plan`：计划读数（这一帧与整份计划算出了什么）
 *
 * 用 **hash 历史**：`lab.html` 是 Vite 的固定入口、按相对路径加载资源，hash 路由既不需要
 * 服务端 rewrite，也不会在 `vite preview` 或直接打开文件时 404。
 */

import { createRouter, createWebHashHistory } from 'vue-router'
import ParamPanel from './components/ParamPanel.vue'
import PlanView from './views/PlanView.vue'

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'params', component: ParamPanel },
    { path: '/plan', name: 'plan', component: PlanView },
    // 任何未知地址都回参数面板，避免手敲错路径看到空白。
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})
