// ============================================================
// UI管理器 - 所有DOM界面的控制
// ============================================================
const UI = {
    screens: {},
    game: null,

    init(game) {
        this.game = game;

        // 缓存所有屏幕元素
        this.screens = {
            mainMenu: document.getElementById('main-menu'),
            levelSelect: document.getElementById('level-select'),
            settings: document.getElementById('settings'),
            pauseMenu: document.getElementById('pause-menu'),
            stuckPopup: document.getElementById('stuck-popup'),
            deathPopup: document.getElementById('death-popup'),
            winPopup: document.getElementById('win-popup'),
            adModal: document.getElementById('ad-modal'),
            hintModal: document.getElementById('hint-modal'),
        };

        this.bindButtons();
        this.updateMenuStats();
    },

    // 绑定所有按钮事件
    bindButtons() {
        // 主菜单
        document.getElementById('btn-start').onclick = () => this.startGame();
        document.getElementById('btn-level-select').onclick = () => this.showLevelSelect();
        document.getElementById('btn-settings').onclick = () => this.showSettings();

        // 关卡选择
        document.getElementById('btn-back-menu').onclick = () => this.showMainMenu();

        // 设置
        document.getElementById('btn-back-menu2').onclick = () => this.showMainMenu();
        document.getElementById('btn-reset-progress').onclick = () => this.resetProgress();

        // 设置开关
        document.getElementById('setting-sound').onchange = (e) => this.toggleSound(e.target.checked);
        document.getElementById('setting-music').onchange = (e) => this.toggleMusic(e.target.checked);
        document.getElementById('setting-vibrate').onchange = (e) => this.toggleVibrate(e.target.checked);
        document.getElementById('setting-fps').onchange = (e) => this.toggleFPS(e.target.checked);

        // 暂停菜单
        document.getElementById('btn-pause').onclick = () => this.game.pauseGame();
        document.getElementById('btn-resume').onclick = () => this.game.resumeGame();
        document.getElementById('btn-restart').onclick = () => this.game.restartLevel();
        document.getElementById('btn-use-hint').onclick = () => this.useHintFromPause();
        document.getElementById('btn-watch-ad-hint').onclick = () => this.watchAdForHint();
        document.getElementById('btn-quit').onclick = () => this.quitToMenu();

        // 卡关弹窗
        document.getElementById('btn-stuck-hint').onclick = () => this.useHintFromStuck();
        document.getElementById('btn-stuck-ad').onclick = () => this.watchAdForHint();
        document.getElementById('btn-stuck-skip').onclick = () => this.skipLevel();
        document.getElementById('btn-stuck-continue').onclick = () => this.closeStuckPopup();

        // 死亡弹窗
        document.getElementById('btn-retry').onclick = () => this.game.retryAfterDeath();
        document.getElementById('btn-death-revive').onclick = () => this.watchAdForRevive();
        document.getElementById('btn-death-hint').onclick = () => this.useHintFromDeath();

        // 通关弹窗
        document.getElementById('btn-next-level').onclick = () => this.game.nextLevel();
        document.getElementById('btn-replay').onclick = () => this.game.restartLevel();
        document.getElementById('btn-win-menu').onclick = () => this.quitToMenu();

        // 广告弹窗
        document.getElementById('btn-ad-close').onclick = () => AdManager.onMockAdClose();

        // 提示弹窗
        document.getElementById('btn-hint-stronger').onclick = () => this.strongerHint();
        document.getElementById('btn-hint-close').onclick = () => this.hideHintModal();
    },

    // 显示/隐藏屏幕
    showScreen(name) {
        // 隐藏所有屏幕
        for (const key in this.screens) {
            this.screens[key].classList.remove('active');
        }
        // 显示指定屏幕
        if (this.screens[name]) {
            this.screens[name].classList.add('active');
        }
    },

    // 隐藏所有屏幕（包括主菜单等非overlay屏幕）
    hideAllScreens() {
        for (const key in this.screens) {
            this.screens[key].classList.remove('active');
        }
    },

    hideAllOverlays() {
        this.screens.pauseMenu.classList.remove('active');
        this.screens.stuckPopup.classList.remove('active');
        this.screens.deathPopup.classList.remove('active');
        this.screens.winPopup.classList.remove('active');
        this.screens.adModal.classList.remove('active');
        this.screens.hintModal.classList.remove('active');
    },

    // 主菜单
    showMainMenu() {
        this.hideAllOverlays();
        this.showScreen('mainMenu');
        this.game.state = CONFIG.STATES.MENU;
        this.updateMenuStats();
        AudioManager.stopMusic();
    },

    updateMenuStats() {
        document.getElementById('menu-hint-count').textContent = `提示券: ${Storage.getHintTickets()}`;
        document.getElementById('menu-total-deaths').textContent = `总死亡: ${Storage.data.totalDeaths}`;
    },

    // 开始游戏（从上次进度或第1关）
    startGame() {
        AudioManager.playClick();
        AudioManager.resume();
        const lastLevel = Storage.data.lastPlayedLevel || 0;
        const levelToStart = Storage.isLevelUnlocked(lastLevel) ? lastLevel : 0;
        this.game.startLevel(levelToStart);
    },

    // 关卡选择
    showLevelSelect() {
        AudioManager.playClick();
        this.showScreen('levelSelect');
        this.renderLevelGrid();
    },

    renderLevelGrid() {
        const grid = document.getElementById('level-grid');
        grid.innerHTML = '';

        LEVELS.forEach((level, index) => {
            const cell = document.createElement('div');
            cell.className = 'level-cell';
            const unlocked = Storage.isLevelUnlocked(index);
            const progress = Storage.getLevelProgress(index);

            if (!unlocked) {
                cell.classList.add('locked');
                cell.innerHTML = '<div class="level-lock">🔒</div>';
            } else {
                if (progress.completed) cell.classList.add('completed');
                const stars = progress.completed ? (progress.bestDeaths <= 3 ? '⭐⭐⭐' : progress.bestDeaths <= 10 ? '⭐⭐' : '⭐') : '';
                cell.innerHTML = `
                    <div class="level-number">${index + 1}</div>
                    <div class="level-stars">${stars}</div>
                `;
                cell.onclick = () => {
                    AudioManager.playClick();
                    this.game.startLevel(index);
                };
            }
            grid.appendChild(cell);
        });
    },

    // 设置
    showSettings() {
        AudioManager.playClick();
        this.showScreen('settings');
        // 同步设置状态
        const s = Storage.getSettings();
        document.getElementById('setting-sound').checked = s.sound;
        document.getElementById('setting-music').checked = s.music;
        document.getElementById('setting-vibrate').checked = s.vibrate;
        document.getElementById('setting-fps').checked = s.showFPS;
    },

    toggleSound(enabled) {
        Storage.updateSettings('sound', enabled);
        AudioManager.setSoundEnabled(enabled);
        AudioManager.playClick();
    },

    toggleMusic(enabled) {
        Storage.updateSettings('music', enabled);
        AudioManager.setMusicEnabled(enabled);
        if (enabled && this.game.state === CONFIG.STATES.PLAYING) {
            AudioManager.startMusic();
        }
    },

    toggleVibrate(enabled) {
        Storage.updateSettings('vibrate', enabled);
    },

    toggleFPS(enabled) {
        Storage.updateSettings('showFPS', enabled);
        document.getElementById('fps-display').classList.toggle('hidden', !enabled);
    },

    resetProgress() {
        if (confirm('确定要重置所有游戏进度吗？这将清除所有关卡解锁、提示券和死亡记录！')) {
            Storage.resetAll();
            this.updateMenuStats();
            AudioManager.playClick();
            this.toast('进度已重置！');
        }
    },

    // 暂停
    showPauseMenu() {
        this.showScreen('pauseMenu');
    },

    // 卡关弹窗
    showStuckPopup(deathCount) {
        document.getElementById('stuck-death-count').textContent = deathCount;
        this.showScreen('stuckPopup');
    },

    closeStuckPopup() {
        this.screens.stuckPopup.classList.remove('active');
        this.game.resumeGame();
    },

    // 死亡弹窗
    showDeathPopup(reason) {
        document.getElementById('death-reason').textContent = reason || '被陷阱坑了';
        // 随机死亡标题
        const titles = ['你死了！', '又死了！', '太惨了！', '没想到吧！', '这就是命！', '再来！'];
        document.getElementById('death-title').textContent = titles[Math.floor(Math.random() * titles.length)];
        this.showScreen('deathPopup');
    },

    // 通关弹窗
    showWinPopup(deaths, time) {
        document.getElementById('win-deaths').textContent = deaths;
        document.getElementById('win-time').textContent = time.toFixed(1);
        this.showScreen('winPopup');
        // 如果是最后一关：进入无限循环，鼓励再来一轮刷新最佳记录（提升留存）
        const nextBtn = document.getElementById('btn-next-level');
        if (this.game.currentLevel >= LEVELS.length - 1) {
            nextBtn.textContent = '🔁 再来一轮，刷新记录';
            nextBtn.onclick = () => {
                this.hideAllScreens();
                this.game.startLevel(0);
            };
        } else {
            nextBtn.textContent = '下一关';
            nextBtn.onclick = () => this.game.nextLevel();
        }
    },

    // 广告弹窗
    showAdModal() {
        document.getElementById('btn-ad-close').disabled = true;
        document.getElementById('btn-ad-close').textContent = '广告结束后领取奖励';
        this.showScreen('adModal');
    },

    updateAdCountdown(count) {
        document.getElementById('ad-countdown').textContent = count;
    },

    enableAdClose() {
        const btn = document.getElementById('btn-ad-close');
        btn.disabled = false;
        btn.textContent = '领取奖励';
    },

    hideAdModal() {
        this.screens.adModal.classList.remove('active');
    },

    // 提示弹窗
    showHintModal(text, level) {
        document.getElementById('hint-text').textContent = text;
        document.getElementById('hint-level-display').textContent = level;
        // 如果已经是最高级，隐藏"更详细"按钮
        const strongerBtn = document.getElementById('btn-hint-stronger');
        if (level >= 4) {
            strongerBtn.style.display = 'none';
        } else {
            strongerBtn.style.display = 'block';
        }
        this.showScreen('hintModal');
    },

    hideHintModal() {
        this.screens.hintModal.classList.remove('active');
        if (this.game.state === CONFIG.STATES.PAUSED) {
            this.game.resumeGame();
        }
    },

    strongerHint() {
        AudioManager.playClick();
        const text = HintSystem.useHint();
        if (text) {
            this.showHintModal(text, HintSystem.hintLevel);
            this.updateHintDisplay(Storage.getHintTickets());
        } else {
            this.toast('提示券不足！看广告可以获得提示券。');
        }
    },

    // 使用提示（从暂停菜单）
    useHintFromPause() {
        AudioManager.playClick();
        const text = HintSystem.useHint();
        if (text) {
            this.updateHintDisplay(Storage.getHintTickets());
            this.showHintModal(text, HintSystem.hintLevel);
        } else {
            this.toast('提示券不足！看广告可以获得提示券。');
        }
    },

    // 使用提示（从卡关弹窗）
    useHintFromStuck() {
        AudioManager.playClick();
        const text = HintSystem.useHint();
        if (text) {
            this.updateHintDisplay(Storage.getHintTickets());
            this.screens.stuckPopup.classList.remove('active');
            this.showHintModal(text, HintSystem.hintLevel);
        } else {
            this.toast('提示券不足！');
        }
    },

    // 使用提示（从死亡弹窗）
    useHintFromDeath() {
        AudioManager.playClick();
        const text = HintSystem.useHint();
        if (text) {
            this.updateHintDisplay(Storage.getHintTickets());
            this.screens.deathPopup.classList.remove('active');
            this.showHintModal(text, HintSystem.hintLevel);
            // 显示提示后自动重试
            setTimeout(() => {
                this.hideHintModal();
                this.game.retryAfterDeath();
            }, 3000);
        } else {
            this.toast('提示券不足！');
        }
    },

    // 看广告得提示
    watchAdForHint() {
        AudioManager.playClick();
        this.hideAllOverlays();
        AdManager.watchAdForHints((completed, count) => {
            if (completed) {
                this.toast(`获得 ${CONFIG.AD_REWARD_TICKETS} 张提示券！当前共 ${count} 张`);
            }
            // 返回游戏
            if (this.game.state === CONFIG.STATES.PAUSED) {
                this.showPauseMenu();
            } else if (this.game.state === CONFIG.STATES.DEAD) {
                // 死亡状态下不自动恢复
            } else {
                this.game.resumeGame();
            }
        });
    },

    // 看广告复活
    watchAdForRevive() {
        AudioManager.playClick();
        AdManager.watchAdForRevive((completed) => {
            if (completed) {
                this.screens.deathPopup.classList.remove('active');
                this.game.revivePlayer();
            }
        });
    },

    // 跳过关卡
    skipLevel() {
        AudioManager.playClick();
        if (confirm('看广告可以跳过本关，确定吗？')) {
            AdManager.watchAdForSkip((completed) => {
                if (completed) {
                    this.screens.stuckPopup.classList.remove('active');
                    this.game.skipLevel();
                }
            });
        }
    },

    // 退出到菜单
    quitToMenu() {
        AudioManager.playClick();
        this.hideAllOverlays();
        this.showMainMenu();
    },

    // 更新HUD
    updateHUD(levelName, deaths, hints) {
        document.getElementById('hud-level-name').textContent = levelName;
        document.getElementById('hud-deaths').textContent = `死亡: ${deaths}`;
        document.getElementById('hud-hints').textContent = `提示券: ${hints}`;
    },

    updateHintDisplay(count) {
        document.getElementById('hud-hints').textContent = `提示券: ${count}`;
        document.getElementById('menu-hint-count').textContent = `提示券: ${count}`;
    },

    updateDeathDisplay(count) {
        document.getElementById('hud-deaths').textContent = `死亡: ${count}`;
    },

    // 显示FPS
    updateFPS(fps) {
        document.getElementById('fps-display').textContent = `FPS: ${fps}`;
    },

    // Toast提示（非阻塞）
    toast(message, duration = 2500) {
        // 移除已有的toast
        const old = document.getElementById('game-toast');
        if (old) old.remove();

        const toast = document.createElement('div');
        toast.id = 'game-toast';
        toast.style.cssText = `
            position: absolute;
            top: 80px;
            left: 50%;
            transform: translateX(-50%);
            background: rgba(0,0,0,0.85);
            color: #fff;
            padding: 12px 24px;
            border-radius: 8px;
            font-size: 14px;
            z-index: 100;
            pointer-events: none;
            transition: opacity 0.3s;
            max-width: 80%;
            text-align: center;
            box-shadow: 0 4px 12px rgba(0,0,0,0.3);
        `;
        toast.textContent = message;
        document.getElementById('game-container').appendChild(toast);

        setTimeout(() => {
            toast.style.opacity = '0';
            setTimeout(() => toast.remove(), 300);
        }, duration);
    }
};
