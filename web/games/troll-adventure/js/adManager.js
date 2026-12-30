// ============================================================
// 广告管理器 - 本地模拟激励视频 + 宿主平台真实激励广告桥接位
// 浏览器中直接运行时使用模拟广告；发布到带激励视频的小游戏平台时，
// 在 init 处桥接平台注入的全局 createRewardedVideoAd 即可。
// ============================================================
const AdManager = {
    // 广告状态
    isPlaying: false,
    countdown: 0,
    rewardCallback: null,
    adUnitId: '',       // 发布时替换为真实广告位 ID
    platformAd: null,   // 宿主平台注入的激励视频实例

    // 广告类型
    AD_TYPES: {
        REWARDED_VIDEO: 'rewarded_video',  // 激励视频
        INTERSTITIAL: 'interstitial',       // 插屏
        BANNER: 'banner'                    // Banner
    },

    init() {
        // 宿主小游戏平台通常会在全局注入 createRewardedVideoAd；
        // 检测到则桥接真实广告，否则使用本地模拟广告，方便直接在浏览器试玩。
        if (typeof globalThis.createRewardedVideoAd === 'function') {
            this.initPlatformAd();
        }
    },

    // 桥接宿主平台激励视频（默认留空，发布时按目标平台文档接入）
    initPlatformAd() {
        try {
            // 发布时在此创建真实广告，例如：
            // this.platformAd = globalThis.createRewardedVideoAd({ adUnitId: this.adUnitId });
            //
            // this.platformAd.onClose((res) => {
            //     if (res && res.isEnded) this.grantReward();
            //     else this.onAdSkipped();
            //     this.isPlaying = false;
            // });
            //
            // this.platformAd.onError((err) => {
            //     console.error('广告加载失败', err);
            //     this.isPlaying = false;
            // });
            console.log('检测到宿主平台广告接口，发布时请配置 adUnitId');
        } catch (e) {
            console.warn('平台广告初始化失败，使用模拟模式', e);
        }
    },

    // 播放激励视频广告
    // rewardCallback: 广告完整观看后的回调
    // adContext: 广告场景描述（用于统计）
    showRewardedAd(rewardCallback, adContext = 'default') {
        if (this.isPlaying) return;

        this.rewardCallback = rewardCallback;
        this.isPlaying = true;

        // 有桥接好的真实广告实例时走真实广告，否则使用本地模拟广告
        if (this.platformAd) {
            this.playPlatformAd();
        } else {
            this.playMockAd();
        }
    },

    // 播放宿主平台真实广告（失败自动降级为模拟）
    playPlatformAd() {
        try {
            this.platformAd.show().then(() => {
                // 广告展示成功
            }).catch((err) => {
                console.error('广告展示失败，降级为模拟', err);
                this.playMockAd();
            });
        } catch (e) {
            console.error('广告调用异常', e);
            this.playMockAd();
        }
    },

    // 播放模拟广告
    playMockAd() {
        this.countdown = CONFIG.AD_DURATION;
        UI.showAdModal();

        const timer = setInterval(() => {
            this.countdown--;
            UI.updateAdCountdown(this.countdown);

            if (this.countdown <= 0) {
                clearInterval(timer);
                UI.enableAdClose();
            }
        }, 1000);
    },

    // 模拟广告关闭（用户点击关闭按钮）
    onMockAdClose() {
        if (this.countdown > 0) {
            // 中途关闭，不发放奖励
            this.onAdSkipped();
        } else {
            // 完整观看，发放奖励
            this.grantReward();
        }
        this.isPlaying = false;
        UI.hideAdModal();
    },

    // 发放奖励
    grantReward() {
        if (this.rewardCallback) {
            this.rewardCallback(true);
            this.rewardCallback = null;
        }
        AudioManager.playCoin();
    },

    // 广告被跳过
    onAdSkipped() {
        if (this.rewardCallback) {
            this.rewardCallback(false);
            this.rewardCallback = null;
        }
    },

    // 看广告得提示券
    watchAdForHints(callback) {
        this.showRewardedAd((completed) => {
            if (completed) {
                const newCount = Storage.addHintTickets(CONFIG.AD_REWARD_TICKETS);
                UI.updateHintDisplay(newCount);
                if (callback) callback(true, newCount);
            } else {
                if (callback) callback(false, 0);
            }
        }, 'hint_tickets');
    },

    // 看广告复活
    watchAdForRevive(callback) {
        this.showRewardedAd((completed) => {
            if (callback) callback(completed);
        }, 'revive');
    },

    // 看广告跳过关卡
    watchAdForSkip(callback) {
        this.showRewardedAd((completed) => {
            if (callback) callback(completed);
        }, 'skip_level');
    },

    // 检查广告是否可用
    isAdAvailable() {
        // 模拟模式下始终可用；接入真实平台后可在此返回广告缓存/加载状态
        return true;
    },

    // 设置广告位ID（发布时调用）
    setAdUnitId(id) {
        this.adUnitId = id;
    }
};
