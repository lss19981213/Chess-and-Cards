import { createRoot } from 'react-dom/client';
import App from './App';
import { bindDeviceSkin } from './device-skin';
import './styles.css';
import './theme.css';
import './enhancements.css';
import './portrait-shell.css';
import './portrait-views.css';
import './portrait-live.css';
import './portrait-cards.css';
import './portrait-board.css';
import './portrait-h5.css';

// 模块样式生效前再写一次属性，与 index.html 启动脚本对齐，并开始监听旋转。
bindDeviceSkin();

const container = document.getElementById('root');
if (!container) throw new Error('缺少 #root 节点');

createRoot(container).render(<App />);
