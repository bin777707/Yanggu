// ============================================================
// 游戏主类 - 状态机、关卡管理、主循环
// ============================================================
class Game {
    constructor() {
        this.state = CONFIG.STATES.MENU;
        this.currentLevel = 0;
        this.level = null;
        this.player = null;
        this.settings = {};
        this.levelDeaths = 0;
        this.levelStartTime = 0;
        this.levelElapsedTime = 0;
        this.stuckPopupShown = false;
        this.lastTime = 0;
        this.fps = 60;
        this.fpsTimer = 0;
        this.fpsFrames = 0;
        this.transitionAlpha = 0;
        this.transitioning = false;
        this.pendingLevel = null;
    }

    init() {
        // 初始化画布
        const canvas = document.getElementById('game-canvas');
        Renderer.init(canvas);
        this.resizeCanvas();
        window.addEventListener('resize', () => this.resizeCanvas());

        // 初始化各系统
        Storage.init();
        AudioManager.init();
        Input.init();
        AdManager.init();
        HintSystem.init(this);
        UI.init(this);

        // 加载设置
        this.settings = Storage.getSettings();
        AudioManager.setSoundEnabled(this.settings.sound);
        AudioManager.setMusicEnabled(this.settings.music);
        if (this.settings.showFPS) {
            document.getElementById('fps-display').classList.remove('hidden');
        }

        // 显示主菜单
        UI.showMainMenu();

        // 启动主循环
        this.lastTime = performance.now();
        requestAnimationFrame((t) => this.gameLoop(t));
    }

    // 自适应画布大小
    resizeCanvas() {
        const container = document.getElementById('game-container');
        const canvas = document.getElementById('game-canvas');

        const gameRatio = CONFIG.GAME_WIDTH / CONFIG.GAME_HEIGHT;
        const windowRatio = window.innerWidth / window.innerHeight;

        let displayWidth, displayHeight;
        if (windowRatio > gameRatio) {
            displayHeight = window.innerHeight;
            displayWidth = displayHeight * gameRatio;
        } else {
            displayWidth = window.innerWidth;
            displayHeight = displayWidth / gameRatio;
        }

        canvas.style.width = displayWidth + 'px';
        canvas.style.height = displayHeight + 'px';

        // 内部分辨率保持逻辑尺寸
        Renderer.resize(CONFIG.GAME_WIDTH, CONFIG.GAME_HEIGHT);
    }

    // 开始关卡
    startLevel(levelIndex) {
        if (levelIndex >= LEVELS.length) {
            UI.quitToMenu();
            return;
        }

        this.currentLevel = levelIndex;
        this.pendingLevel = levelIndex;
        this.transitioning = true;
        this.transitionAlpha = 0;

        // 渐出后加载关卡
        const fadeOut = setInterval(() => {
            this.transitionAlpha += 0.08;
            if (this.transitionAlpha >= 1) {
                clearInterval(fadeOut);
                this.loadLevel(levelIndex);
                // 渐入
                const fadeIn = setInterval(() => {
                    this.transitionAlpha -= 0.08;
                    if (this.transitionAlpha <= 0) {
                        this.transitionAlpha = 0;
                        this.transitioning = false;
                        clearInterval(fadeIn);
                    }
                }, 16);
            }
        }, 16);
    }

    // 加载关卡数据
    loadLevel(levelIndex) {
        const levelData = LEVELS[levelIndex];

        // 构建关卡对象
        this.level = {
            ...levelData,
            entities: [],
            solidBlocks: [...levelData.solidBlocks],
            movingPlatforms: [],
            boxes: [],
        };

        // 创建玩家
        this.player = new Player(levelData.playerStart.x, levelData.playerStart.y);

        // 创建陷阱
        for (const trapData of levelData.traps) {
            if (!trapData.class || trapData.class === 'Enemy') continue;
            const trap = this.createTrap(trapData);
            if (trap) {
                this.level.entities.push(trap);
            }
        }

        // 创建可推箱子（解谜物件，同时进 boxes 供物理推动、entities 供渲染）
        for (const boxData of (levelData.boxes || [])) {
            const box = new PushBox(boxData.x, boxData.y, boxData);
            this.level.boxes.push(box);
            this.level.entities.push(box);
        }

        // 创建敌人
        for (const enemyData of levelData.enemies) {
            const enemy = new Enemy(enemyData.x, enemyData.y, enemyData);
            this.level.entities.push(enemy);
        }

        // 创建金币
        for (const coinData of levelData.coins) {
            this.level.entities.push(new Coin(coinData.x, coinData.y));
        }

        // 创建弹簧
        for (const springData of levelData.springs) {
            this.level.entities.push(new Spring(springData.x, springData.y, springData));
        }

        // 创建移动平台
        for (const mpData of levelData.movingPlatforms) {
            const mp = new MovingPlatform(mpData.x, mpData.y, mpData);
            this.level.movingPlatforms.push(mp);
            this.level.entities.push(mp);
        }

        // 创建终点
        this.level.entities.push(new Goal(levelData.goal.x, levelData.goal.y));

        // 重置关卡状态
        this.levelDeaths = 0;
        this.levelStartTime = performance.now();
        this.levelElapsedTime = 0;
        this.stuckPopupShown = false;

        // 重置提示系统
        HintSystem.setLevel(levelIndex);

        // 更新UI
        UI.hideAllScreens();
        UI.updateHUD(levelData.name, 0, Storage.getHintTickets());

        // 设置状态
        this.state = CONFIG.STATES.PLAYING;
        Storage.setLastPlayedLevel(levelIndex);
        Storage.resetLevelDeaths(levelIndex);

        // 播放音乐
        if (this.settings.music) {
            AudioManager.startMusic();
        }
    }

    // 创建陷阱实例
    createTrap(data) {
        const options = {
            deathReason: data.deathReason,
            hintText: data.hintText,
            ...data
        };

        switch (data.class) {
            case 'InvisibleBlockTrap':
                return new InvisibleBlockTrap(data.x, data.y, options);
            case 'CollapseFloorTrap':
                return new CollapseFloorTrap(data.x, data.y, options);
            case 'SpikeBlockTrap':
                return new SpikeBlockTrap(data.x, data.y, options);
            case 'FakeGoalTrap':
                return new FakeGoalTrap(data.x, data.y, options);
            case 'DeadlyDecorationTrap':
                return new DeadlyDecorationTrap(data.x, data.y, options);
            case 'NegativeItemTrap':
                return new NegativeItemTrap(data.x, data.y, options);
            case 'StaticSpike':
                return new StaticSpike(data.x, data.y, options);
            case 'SpikeRiseTrap':
                return new SpikeRiseTrap(data.x, data.y, options);
            default:
                console.warn('未知陷阱类型:', data.class);
                return null;
        }
    }

    // 主循环
    gameLoop(currentTime) {
        const dt = Math.min((currentTime - this.lastTime) / 1000, 0.05); // 限制最大dt
        this.lastTime = currentTime;

        // FPS计算
        this.fpsFrames++;
        this.fpsTimer += dt;
        if (this.fpsTimer >= 1) {
            this.fps = Math.round(this.fpsFrames / this.fpsTimer);
            this.fpsFrames = 0;
            this.fpsTimer = 0;
            if (this.settings.showFPS) {
                UI.updateFPS(this.fps);
            }
        }

        // 更新
        this.update(dt);

        // 渲染
        this.render();

        // 清除输入的justPressed
        Input.lateUpdate();
        Input.clearTouchJumpPressed();

        requestAnimationFrame((t) => this.gameLoop(t));
    }

    // 更新逻辑
    update(dt) {
        if (this.state !== CONFIG.STATES.PLAYING) return;
        if (this.transitioning) return;

        // 暂停键
        if (Input.pausePressed) {
            this.pauseGame();
            return;
        }

        // 计时
        this.levelElapsedTime = (performance.now() - this.levelStartTime) / 1000;

        // 可推箱子先做重力/落地，保证玩家推动时位置稳定
        for (const box of this.level.boxes) {
            if (box.active) box.update(dt, this);
        }

        // 更新玩家
        this.player.update(dt, this);

        // 更新所有实体（PushBox 已在上方更新，跳过）
        for (const entity of this.level.entities) {
            if (entity instanceof PushBox) continue;
            if (entity.active && entity.update) {
                entity.update(dt, this);
            }
        }

        // 更新移动平台
        for (const mp of this.level.movingPlatforms) {
            if (mp.active) mp.update(dt, this);
        }

        // 陷阱触发检测
        for (const entity of this.level.entities) {
            if (entity instanceof Trap && entity.active && !this.player.isDead) {
                if (entity.checkTrigger(this.player, this)) {
                    entity.trigger(this.player, this);
                }
            }
        }

        // 更新摄像机
        Renderer.updateCamera(this.player, this.level);

        // 更新粒子
        Renderer.updateParticles();

        // 更新提示系统
        HintSystem.update(dt);

        // 卡关检测
        this.checkStuck();

        // 死亡后延迟显示弹窗
        if (this.player.isDead && this.player.deathTimer > 1.2 && this.state === CONFIG.STATES.PLAYING) {
            this.state = CONFIG.STATES.DEAD;
            UI.showDeathPopup(this.player.deathReason || '被陷阱坑了');
        }
    }

    // 渲染
    render() {
        if (this.level && this.state !== CONFIG.STATES.MENU) {
            Renderer.render(this);

            // 场景过渡
            if (this.transitionAlpha > 0) {
                Renderer.fadeOut(this.transitionAlpha);
            }
        } else {
            // 菜单背景
            const ctx = Renderer.ctx;
            ctx.fillStyle = '#87CEEB';
            ctx.fillRect(0, 0, CONFIG.GAME_WIDTH, CONFIG.GAME_HEIGHT);
            // 简单的背景装饰
            ctx.fillStyle = 'rgba(255,255,255,0.6)';
            for (let i = 0; i < 5; i++) {
                const cx = (i * 250 + Date.now() * 0.01) % (CONFIG.GAME_WIDTH + 100) - 50;
                const cy = 60 + (i % 3) * 40;
                ctx.beginPath();
                ctx.arc(cx, cy, 20, 0, Math.PI * 2);
                ctx.arc(cx + 25, cy - 5, 25, 0, Math.PI * 2);
                ctx.arc(cx + 50, cy, 20, 0, Math.PI * 2);
                ctx.fill();
            }
            // 地面
            ctx.fillStyle = '#228B22';
            ctx.fillRect(0, CONFIG.GAME_HEIGHT - 60, CONFIG.GAME_WIDTH, 10);
            ctx.fillStyle = '#8B4513';
            ctx.fillRect(0, CONFIG.GAME_HEIGHT - 50, CONFIG.GAME_WIDTH, 50);
        }
    }

    // 玩家死亡回调
    onPlayerDeath(reason) {
        this.player.deathReason = reason;
        this.levelDeaths++;
        Storage.recordDeath(this.currentLevel);
        UI.updateDeathDisplay(this.levelDeaths);
        Renderer.shake(8);
        Renderer.addParticle(this.player.centerX, this.player.centerY, '#ff0000', 15);
    }

    // 关卡完成回调
    onLevelComplete() {
        if (this.state !== CONFIG.STATES.PLAYING) return;
        this.state = CONFIG.STATES.WIN;
        AudioManager.playWin();
        Renderer.shake(4);
        Renderer.addParticle(this.player.centerX, this.player.centerY, '#FFD700', 20);

        // 记录通关
        Storage.recordWin(this.currentLevel, this.levelDeaths, this.levelElapsedTime);

        // 延迟显示通关弹窗
        setTimeout(() => {
            UI.showWinPopup(this.levelDeaths, this.levelElapsedTime);
        }, 800);
    }

    // 卡关检测
    checkStuck() {
        if (this.stuckPopupShown) return;
        if (this.levelDeaths >= CONFIG.STUCK_DEATH_THRESHOLD ||
            this.levelElapsedTime >= CONFIG.STUCK_TIME_THRESHOLD) {
            this.stuckPopupShown = true;
            this.pauseGame();
            setTimeout(() => {
                UI.showStuckPopup(this.levelDeaths);
            }, 300);
        }
    }

    // 暂停游戏
    pauseGame() {
        if (this.state !== CONFIG.STATES.PLAYING) return;
        this.state = CONFIG.STATES.PAUSED;
        UI.showPauseMenu();
        AudioManager.stopMusic();
    }

    // 继续游戏
    resumeGame() {
        if (this.state !== CONFIG.STATES.PAUSED) return;
        this.state = CONFIG.STATES.PLAYING;
        UI.hideAllOverlays();
        if (this.settings.music) AudioManager.startMusic();
    }

    // 重新开始关卡
    restartLevel() {
        UI.hideAllOverlays();
        this.startLevel(this.currentLevel);
    }

    // 死亡后重试
    retryAfterDeath() {
        UI.hideAllOverlays();
        this.loadLevel(this.currentLevel);
    }

    // 复活玩家
    revivePlayer() {
        if (!this.player || !this.player.isDead) return;
        this.player.isDead = false;
        this.player.deathTimer = 0;
        this.player.vy = 0;
        this.player.invincible = true;
        this.player.invincibleTimer = 3;
        // 复活到最近的安全位置（简化：回到起点）
        this.player.x = this.level.playerStart.x;
        this.player.y = this.level.playerStart.y;
        this.state = CONFIG.STATES.PLAYING;
        UI.hideAllOverlays();
    }

    // 下一关
    nextLevel() {
        UI.hideAllOverlays();
        if (this.currentLevel < LEVELS.length - 1) {
            this.startLevel(this.currentLevel + 1);
        } else {
            UI.quitToMenu();
        }
    }

    // 跳过关卡
    skipLevel() {
        // 标记为已通关（但记录高死亡数）
        Storage.recordWin(this.currentLevel, 999, 999);
        this.nextLevel();
    }
}
