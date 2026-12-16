/**
 * 成品图的几何。
 *
 * 只有一条关系值得记住：
 *
 * ```
 * 成品图世界高度 = 成品图行数 × 墙的行高
 * ```
 *
 * 行数不是旋钮，它是计划自己的分带数（当前素材 400）。正因为如此，最远取景时「一张墙海报」
 * 和「成品图里的一张海报」严格同尺寸——相机的终点因而是一次测量，而不是一个设计选择。
 */

import type { SlotPlan } from '../../../scripts/mosaic'
import type { LabScene } from '../scene'

/** 成品图的纵向海报行数（= 计划的分带数）。 */
export const pictureRows = (plan: SlotPlan): number => Math.max(1, Math.round(plan.size[1] / plan.bandHeight))

/** 成品图的世界高度。 */
export const pictureWorldHeight = (plan: SlotPlan, scene: LabScene): number => pictureRows(plan) * scene.rowHeight
