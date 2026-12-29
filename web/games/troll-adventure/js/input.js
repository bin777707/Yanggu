// 输入管理 - 键盘 + 触屏
const Input = {
    keys: {},
    touchState: {
        left: false,
        right: false,
        jump: false
    },
    justPressed: {},
    enabled: true,

    init() {
        // 键盘事件
        window.addEventListener('keydown', (e) => this.onKeyDown(e));
        window.addEventListener('keyup', (e) => this.onKeyUp(e));

        // 防止页面滚动
        window.addEventListener('keydown', (e) => {
            if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
                e.preventDefault();
            }
        }, { passive: false });

        // 触屏按钮
        this.initTouchControls();

        // 检测移动设备显示虚拟按键
        if (Utils.isMobile()) {
            document.getElementById('touch-controls').classList.add('visible');
        }
    },

    onKeyDown(e) {
        if (!this.enabled) return;
        if (!this.keys[e.code]) {
            this.justPressed[e.code] = true;
        }
        this.keys[e.code] = true;
    },

    onKeyUp(e) {
        this.keys[e.code] = false;
    },

    // 每帧结束后清除 justPressed
    lateUpdate() {
        this.justPressed = {};
    },

    // 是否按下（持续）
    isDown(code) {
        return this.keys[code] === true;
    },

    // 是否刚按下（单次）
    isJustPressed(code) {
        return this.justPressed[code] === true;
    },

    // 左移
    get left() {
        return this.isDown('ArrowLeft') || this.isDown('KeyA') || this.touchState.left;
    },

    // 右移
    get right() {
        return this.isDown('ArrowRight') || this.isDown('KeyD') || this.touchState.right;
    },

    // 跳跃（按下瞬间）
    get jumpPressed() {
        return this.isJustPressed('ArrowUp') || this.isJustPressed('KeyW') ||
               this.isJustPressed('Space') || this.touchState.jumpPressed;
    },

    // 跳跃（持续按住，用于可变跳跃高度）
    get jumpHeld() {
        return this.isDown('ArrowUp') || this.isDown('KeyW') ||
               this.isDown('Space') || this.touchState.jump;
    },

    // 暂停
    get pausePressed() {
        return this.isJustPressed('Escape') || this.isJustPressed('KeyP');
    },

    // 初始化触屏控制
    initTouchControls() {
        const btnLeft = document.getElementById('btn-left');
        const btnRight = document.getElementById('btn-right');
        const btnJump = document.getElementById('btn-jump');

        const handleTouchStart = (btn, key) => {
            btn.addEventListener('touchstart', (e) => {
                e.preventDefault();
                this.touchState[key] = true;
                if (key === 'jump') this.touchState.jumpPressed = true;
                btn.classList.add('pressed');
            }, { passive: false });
        };

        const handleTouchEnd = (btn, key) => {
            const end = (e) => {
                e.preventDefault();
                this.touchState[key] = false;
                btn.classList.remove('pressed');
            };
            btn.addEventListener('touchend', end, { passive: false });
            btn.addEventListener('touchcancel', end, { passive: false });
            btn.addEventListener('touchleave', end, { passive: false });
        };

        // 鼠标事件（桌面端也能点）
        const handleMouseDown = (btn, key) => {
            btn.addEventListener('mousedown', (e) => {
                e.preventDefault();
                this.touchState[key] = true;
                if (key === 'jump') this.touchState.jumpPressed = true;
                btn.classList.add('pressed');
            });
        };
        const handleMouseUp = (btn, key) => {
            const end = (e) => {
                e.preventDefault();
                this.touchState[key] = false;
                btn.classList.remove('pressed');
            };
            btn.addEventListener('mouseup', end);
            btn.addEventListener('mouseleave', end);
        };

        [btnLeft, btnRight, btnJump].forEach((btn, i) => {
            const key = ['left', 'right', 'jump'][i];
            handleTouchStart(btn, key);
            handleTouchEnd(btn, key);
            handleMouseDown(btn, key);
            handleMouseUp(btn, key);
        });
    },

    // 清除触屏跳跃的单次触发
    clearTouchJumpPressed() {
        this.touchState.jumpPressed = false;
    },

    // 重置所有输入状态
    reset() {
        this.keys = {};
        this.justPressed = {};
        this.touchState = { left: false, right: false, jump: false, jumpPressed: false };
    }
};
