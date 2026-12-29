// 游戏全局配置
const CONFIG = {
    // 游戏基本信息
    GAME_NAME: '无厘头大冒险',
    VERSION: '1.0.0',

    // 画布逻辑尺寸（横版）
    GAME_WIDTH: 960,
    GAME_HEIGHT: 540,

    // 瓦片大小
    TILE_SIZE: 40,

    // 物理参数
    GRAVITY: 0.6,
    MAX_FALL_SPEED: 14,
    PLAYER_SPEED: 4,
    PLAYER_JUMP_FORCE: -12,
    PLAYER_DOUBLE_JUMP_FORCE: -10.5,  // 二段跳力度略小，手感更好
    PLAYER_MAX_JUMPS: 2,               // 最大跳跃次数（1=单跳，2=二段跳）
    PLAYER_WIDTH: 32,
    PLAYER_HEIGHT: 36,

    // 游戏状态
    STATES: {
        MENU: 'menu',
        LEVEL_SELECT: 'level_select',
        SETTINGS: 'settings',
        PLAYING: 'playing',
        PAUSED: 'paused',
        DEAD: 'dead',
        WIN: 'win',
        AD: 'ad'
    },

    // 陷阱类型
    TRAP_TYPES: {
        INVISIBLE_BLOCK: 'invisible_block',     // 隐形方块（跳跃时撞头）
        COLLAPSE_FLOOR: 'collapse_floor',       // 塌陷地板
        SPIKE_BLOCK: 'spike_block',              // 尖刺方块（顶出尖刺）
        FAKE_GOAL: 'fake_goal',                  // 假终点
        ENEMY_AMBUSH: 'enemy_ambush',            // 敌人伏击（突然出现/加速）
        DEADLY_DECORATION: 'deadly_decoration',  // 致命装饰（背景元素攻击）
        NEGATIVE_ITEM: 'negative_item',          // 负向道具（吃了出事）
        STATIC_SPIKE: 'static_spike',            // 地面静态尖刺（碰到就死）
        SPIKE_RISE: 'spike_rise',                // 伸缩尖刺（靠近从地面弹出）
        MOVING_PLATFORM: 'moving_platform',      // 移动平台（正常机制）
        SPRING: 'spring',                         // 弹簧（正常机制）
        COIN: 'coin'                              // 金币（收集品）
    },

    // 提示等级
    HINT_LEVELS: {
        1: '区域警告',    // 箭头指向危险区域
        2: '范围显示',    // 显示陷阱触发范围
        3: '安全路线',    // 画出安全行走路线
        4: '操作演示'     // 慢动作演示过关
    },

    // 卡关阈值
    STUCK_DEATH_THRESHOLD: 5,      // 死亡次数触发卡关弹窗
    STUCK_TIME_THRESHOLD: 90,      // 单关停留时间（秒）触发卡关

    // 初始提示券
    INITIAL_HINT_TICKETS: 3,
    AD_REWARD_TICKETS: 3,          // 看一次广告获得的提示券

    // 广告模拟时长（秒）
    AD_DURATION: 5,

    // 颜色主题（像素风）
    COLORS: {
        sky: '#87CEEB',
        skyDark: '#5BA3D9',
        ground: '#8B4513',
        groundTop: '#228B22',
        groundDark: '#654321',
        brick: '#CD853F',
        brickDark: '#8B6914',
        player: '#FFFFFF',
        playerDark: '#CCCCCC',
        playerEye: '#000000',
        enemy: '#8B0000',
        enemyDark: '#660000',
        spike: '#C0C0C0',
        spikeDark: '#808080',
        coin: '#FFD700',
        coinDark: '#DAA520',
        goal: '#2ECC71',
        flagPole: '#8B4513',
        cloud: '#FFFFFF',
        pipe: '#00AA00',
        pipeDark: '#006600',
        questionBlock: '#FFA500',
        usedBlock: '#8B6914',
        spring: '#FF69B4',
        text: '#FFFFFF',
        textShadow: '#000000'
    },

    // 每关世界主题（糖果卡通配色：天空渐变 / 远近景 / 地形 / 装饰）
    THEMES: {
        // 第1关：春日草地（清新）
        meadow: {
            skyTop: '#A8E6FF', skyBottom: '#E8FAFF',
            far: '#9FD0E8', mid: '#8FD8A0', near: '#5FC06E',
            cloud: '#FFFFFF',
            groundTop: '#6FD45A', groundTopDark: '#4CAF44',
            ground: '#C98A4B', groundDark: '#A66A33',
            brick: '#E0A860', brickDark: '#B57E38',
            decor: 'flower'
        },
        // 第2关：黄昏沙漠（暖橙）
        dusk: {
            skyTop: '#FFB36B', skyBottom: '#FFE3B0',
            far: '#E89A6A', mid: '#F0B878', near: '#E0A058',
            cloud: '#FFF1DC',
            groundTop: '#F2C14E', groundTopDark: '#D9A432',
            ground: '#C98A4B', groundDark: '#A66A33',
            brick: '#E8A95C', brickDark: '#C07F3A',
            decor: 'cactus'
        },
        // 第3关：星夜（梦幻紫蓝）
        night: {
            skyTop: '#2A2356', skyBottom: '#5B4E96',
            far: '#3E3478', mid: '#4A3F86', near: '#574A99',
            cloud: '#B9B0E8',
            groundTop: '#7C6BB8', groundTopDark: '#5E4F99',
            ground: '#4A3E78', groundDark: '#382F5E',
            brick: '#6E5FA8', brickDark: '#524684',
            decor: 'star'
        },
        // 第4关：幽暗洞穴（青绿）
        cave: {
            skyTop: '#1F3A47', skyBottom: '#335E63',
            far: '#2A4D57', mid: '#336068', near: '#3D7076',
            cloud: '#9FC9C4',
            groundTop: '#4FA3A0', groundTopDark: '#3A827F',
            ground: '#5A4A42', groundDark: '#443832',
            brick: '#7A6658', brickDark: '#5C4C40',
            decor: 'crystal'
        },
        // 第5关：云端天空城（粉橙梦幻）
        sky: {
            skyTop: '#B5A8FF', skyBottom: '#FFD9F0',
            far: '#C9B8F5', mid: '#DCC8F8', near: '#EBD9FB',
            cloud: '#FFFFFF',
            groundTop: '#F2A6C8', groundTopDark: '#D982AC',
            ground: '#B79AE0', groundDark: '#9478BE',
            brick: '#C9A8EE', brickDark: '#A482D2',
            decor: 'cloud'
        }
    },

    // 默认主题（未指定 theme 时使用）
    DEFAULT_THEME: 'meadow',

    // 音效配置
    SOUND_VOLUME: 0.3,
    MUSIC_VOLUME: 0.15,

    // 存档键名
    STORAGE_KEY: 'troll_adventure_save_v1'
};
