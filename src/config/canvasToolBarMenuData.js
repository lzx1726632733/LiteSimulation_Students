import coordinateSystemIcon from '../assets/icons/coordinateSystem.svg';
import canvasGridIcon from '../assets/icons/canvasGrid.svg';
import componentLabelIcon from '../assets/icons/componentLabel.svg';
import autoAlignmentIcon from '../assets/icons/autoAlignment.svg';
import startIcon from '../assets/icons/start.svg';
import pauseIcon from '../assets/icons/pause.svg';
import stopIcon from '../assets/icons/stop.svg';
import resetIcon from '../assets/icons/reset.svg';
import speedIcon from '../assets/icons/speed.svg';
import clockIcon from '../assets/icons/clock.svg';

export const simulationToolBarMenus = {
  start: { name: '开始仿真', icon: startIcon },
  pause: { name: '暂停仿真', icon: pauseIcon },
  resume: { name: '继续仿真', icon: startIcon },
  stop: { name: '终止仿真', icon: stopIcon },
  reset: { name: '重置仿真', icon: resetIcon },
  speed: { name: '仿真速度', icon: speedIcon, min: 0.1, max: 60, step: 0.1, defaultValue: 1 },
  clock: { name: '仿真时间', icon: clockIcon },
};

export const canvasToolBarMenus = [
  { id: 'coordinate-system', name: '坐标系', icon: coordinateSystemIcon },
  { id: 'grid', name: '画布网格', icon: canvasGridIcon },
  { id: 'names', name: '控件名称', icon: componentLabelIcon },
  { id: 'autoAlignment', name: '自动对齐', icon: autoAlignmentIcon },
]
