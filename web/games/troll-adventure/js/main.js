// ============================================================
// 游戏入口
// ============================================================

// 等待DOM加载完成
document.addEventListener('DOMContentLoaded', () => {
    // 创建游戏实例
    window.game = new Game();

    // 初始化游戏
    window.game.init();

    // 防止页面滚动（移动端）
    document.addEventListener('touchmove', (e) => {
        if (e.target.closest('#game-container')) {
            e.preventDefault();
        }
    }, { passive: false });

    // 页面可见性变化时暂停
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && window.game.state === CONFIG.STATES.PLAYING) {
            window.game.pauseGame();
        }
    });

    console.log('%c🎮 无厘头大冒险 v' + CONFIG.VERSION, 'color: #ffd700; font-size: 16px; font-weight: bold;');
    console.log('%c一个充满"惊喜"的横版闯关游戏', 'color: #aaa; font-size: 12px;');
    console.log('%c操作: ← → 移动 | ↑/空格 跳跃 | ESC 暂停', 'color: #0f0; font-size: 12px;');
});
