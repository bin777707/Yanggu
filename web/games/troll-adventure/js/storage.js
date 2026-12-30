// 本地存档管理
const Storage = {
    data: null,

    // 默认存档数据
    getDefaultData() {
        return {
            version: CONFIG.VERSION,
            hintTickets: CONFIG.INITIAL_HINT_TICKETS,
            totalDeaths: 0,
            totalWins: 0,
            totalPlayTime: 0,
            unlockedLevels: 1,  // 已解锁关卡数
            levelProgress: {},   // { levelIndex: { completed: bool, bestDeaths: number, bestTime: number, deaths: number } }
            settings: {
                sound: true,
                music: true,
                vibrate: true,
                showFPS: false
            },
            seenTutorial: false,
            lastPlayedLevel: 0
        };
    },

    // 初始化/加载存档
    init() {
        try {
            const saved = localStorage.getItem(CONFIG.STORAGE_KEY);
            if (saved) {
                this.data = JSON.parse(saved);
                // 版本迁移检查
                if (this.data.version !== CONFIG.VERSION) {
                    this.migrate();
                }
            } else {
                this.data = this.getDefaultData();
                this.save();
            }
        } catch (e) {
            console.warn('存档加载失败，使用默认数据', e);
            this.data = this.getDefaultData();
        }
        return this.data;
    },

    // 保存存档
    save() {
        try {
            localStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify(this.data));
        } catch (e) {
            console.warn('存档保存失败', e);
        }
    },

    // 版本迁移
    migrate() {
        const defaultData = this.getDefaultData();
        // 合并新增字段
        this.data = { ...defaultData, ...this.data, version: CONFIG.VERSION };
        this.save();
    },

    // 获取提示券数量
    getHintTickets() {
        return this.data.hintTickets;
    },

    // 增加提示券
    addHintTickets(count) {
        this.data.hintTickets += count;
        this.save();
        return this.data.hintTickets;
    },

    // 消耗提示券
    useHintTicket() {
        if (this.data.hintTickets > 0) {
            this.data.hintTickets--;
            this.save();
            return true;
        }
        return false;
    },

    // 记录死亡
    recordDeath(levelIndex) {
        this.data.totalDeaths++;
        if (!this.data.levelProgress[levelIndex]) {
            this.data.levelProgress[levelIndex] = { completed: false, bestDeaths: Infinity, bestTime: Infinity, deaths: 0 };
        }
        this.data.levelProgress[levelIndex].deaths++;
        this.save();
    },

    // 获取关卡死亡数
    getLevelDeaths(levelIndex) {
        if (this.data.levelProgress[levelIndex]) {
            return this.data.levelProgress[levelIndex].deaths || 0;
        }
        return 0;
    },

    // 重置关卡死亡计数（开始新的一局时）
    resetLevelDeaths(levelIndex) {
        if (this.data.levelProgress[levelIndex]) {
            this.data.levelProgress[levelIndex].deaths = 0;
            this.save();
        }
    },

    // 记录通关
    recordWin(levelIndex, deaths, time) {
        this.data.totalWins++;
        if (!this.data.levelProgress[levelIndex]) {
            this.data.levelProgress[levelIndex] = { completed: false, bestDeaths: Infinity, bestTime: Infinity, deaths: 0 };
        }
        const progress = this.data.levelProgress[levelIndex];
        progress.completed = true;
        progress.bestDeaths = Math.min(progress.bestDeaths, deaths);
        progress.bestTime = Math.min(progress.bestTime, time);

        // 解锁下一关
        if (levelIndex + 1 >= this.data.unlockedLevels) {
            this.data.unlockedLevels = levelIndex + 2;
        }
        this.data.lastPlayedLevel = levelIndex;
        this.save();
    },

    // 获取关卡进度
    getLevelProgress(levelIndex) {
        return this.data.levelProgress[levelIndex] || { completed: false, bestDeaths: Infinity, bestTime: Infinity, deaths: 0 };
    },

    // 关卡是否解锁
    isLevelUnlocked(levelIndex) {
        return levelIndex < this.data.unlockedLevels;
    },

    // 获取设置
    getSettings() {
        return this.data.settings;
    },

    // 更新设置
    updateSettings(key, value) {
        this.data.settings[key] = value;
        this.save();
    },

    // 重置所有进度
    resetAll() {
        this.data = this.getDefaultData();
        this.save();
    },

    // 增加游戏时间
    addPlayTime(seconds) {
        this.data.totalPlayTime += seconds;
        // 不需要每次都保存，太频繁
    },

    // 设置最后玩的关卡
    setLastPlayedLevel(levelIndex) {
        this.data.lastPlayedLevel = levelIndex;
        this.save();
    }
};
