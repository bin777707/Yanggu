// ============================================================
// 关卡数据 - 5个原创关卡（短地图·推箱子解谜版 + 世界主题）
// 坐标单位：像素，瓦片大小 40px
//
// 设计思路（参考经典横版平台跳跃/恶搞闯关与推箱子解谜，并结合超短关卡节奏）：
// 1. 每关固定 1150px 超短地图：移速240px/s，熟练通关10-18秒，
//    失败一键重开，贴合"再来一局"的短循环。
// 2. 核心是【无厘头解谜】而非手残：每关都有一只可推木箱，把它推到
//    终点高台下、踩着箱子跳更高才能拔到旗台上的旗子（地面直接跳差一点，
//    踩箱子稳上）。推箱子是每关稳定的"动脑正解"，陷阱只做调味、数量克制。
// 3. 坑在"被骗"：诱饵金币头顶隐形砖、平地伸缩刺、毒/反向蘑菇、
//    装睡伏兵、砸落的云、假终点——第一次中招、记住后稳过，死得好笑。
// 4. 已移除"塌陷地板"（踩上延迟掉落），改为更可读的明坑/机关。
// 5. 每关一个世界主题（theme）：草地/黄昏/星夜/洞穴/天空，视觉不重样。
//
// 跳跃可达性（物理 GRAVITY=0.6，已用脚本复算）：
//    地面一段满跳上升约126px、踩箱(垫高40)一段约166px；
//    故旗台统一高150(顶面y=310)：地面一段(脚底到334)上不去，
//    踩箱一段(脚底到294)可稳上——推箱子是正解，二段跳是高手捷径。
// ============================================================

const TILE = CONFIG.TILE_SIZE;
const GROUND_Y = CONFIG.GAME_HEIGHT - TILE * 2; // 地面顶部Y坐标（=460）

// 辅助函数：创建地面段
function ground(x, width, y = GROUND_Y, height = TILE * 2) {
    return { x, y, width, height, type: 'ground' };
}

// 辅助函数：创建砖块平台
function brick(x, y, width = TILE, height = TILE) {
    return { x, y, width, height, type: 'brick' };
}

// 终点高台：顶面 y=310（高150），旗子插在台顶
function goalPlatform(x, width = 270) {
    return ground(x, width, GROUND_Y - 150, 150);
}

const LEVELS = [
    // ============================================================
    // 第1关：推箱拔旗（春日草地）—— 教学：推箱子踩高拔旗 + 伸缩刺 + 诱饵砖
    // ============================================================
    {
        name: '第1关：推箱拔旗',
        theme: 'meadow',
        width: 1150,
        height: CONFIG.GAME_HEIGHT,
        playerStart: { x: 50, y: GROUND_Y - CONFIG.PLAYER_HEIGHT },

        solidBlocks: [
            ground(0, 1150),          // 全程平地（教学不挖坑，零操作门槛）
            goalPlatform(880),        // 880-1150 终点高台，顶面310
        ],

        // 可推木箱：推到高台墙根(840)，踩着它跳上旗台
        boxes: [
            { x: 680, y: GROUND_Y - 40 }
        ],

        traps: [
            // 伸缩刺：教学机关，靠近先亮红感叹号再弹出，可勾引/跳过
            {
                class: 'SpikeRiseTrap',
                x: 380, y: GROUND_Y - 28, spikeCount: 3, spikeWidth: 16,
                deathReason: '平地上突然冒出尖刺！',
                hintText: '地面有细裂缝，靠近会弹尖刺，看到红感叹号就后退，勾引它弹出后再跳过。'
            },
            // 隐形砖：诱饵金币头顶，贪跳吃币会撞头（直接走过去则无事）
            {
                class: 'InvisibleBlockTrap',
                x: 520, y: GROUND_Y - 110, width: 40, height: 40,
                deathReason: '空中凭空冒出砖块把你撞下去了！',
                hintText: '那枚金币是诱饵，跳起来吃会撞到隐形砖，无视它就好。'
            },
        ],

        enemies: [],

        coins: [
            { x: 240, y: GROUND_Y - 40 },
            { x: 530, y: GROUND_Y - 70 },   // 诱饵金币
            { x: 760, y: GROUND_Y - 40 },
        ],

        springs: [],
        movingPlatforms: [],

        goal: { x: 1060, y: GROUND_Y - 150 - 160 },

        hints: {
            1: '把木箱推到右边高台下，踩着箱子跳上去拔旗子！',
            2: '靠近木箱按住方向就能推；地面裂缝会冒刺，先勾引它弹出再跳过；空中金币是诱饵别跳着吃。',
            3: '把箱子一路推到高台墙根，跳上箱子，再跳上高台即可通关。',
            4: '路线：向右走 → 勾引/跳过伸缩刺 → 无视诱饵金币 → 把木箱推到高台根 → 踩箱子跳上高台 → 拔旗'
        }
    },

    // ============================================================
    // 第2关：沙海推箱（黄昏沙漠）—— 毒蘑菇 / 坑 / 伸缩刺 / 巡逻怪 + 推箱登顶
    // ============================================================
    {
        name: '第2关：沙海推箱',
        theme: 'dusk',
        width: 1150,
        height: CONFIG.GAME_HEIGHT,
        playerStart: { x: 50, y: GROUND_Y - CONFIG.PLAYER_HEIGHT },

        solidBlocks: [
            ground(0, 400),          // 0-400
            ground(480, 400),        // 480-880（400-480坑，宽80，二段跳轻松过）
            goalPlatform(880),       // 880-1150 终点高台
        ],

        boxes: [
            { x: 600, y: GROUND_Y - 40 }  // 推到840墙根
        ],

        traps: [
            // 毒蘑菇：看着像奖励，吃了直接死（解法：绕开）
            {
                class: 'NegativeItemTrap',
                x: 240, y: GROUND_Y - 28, width: 28, height: 28,
                effect: 'death',
                deathReason: '那蘑菇不能吃，是毒的！',
                hintText: '地上的暗紫蘑菇是陷阱，绕开别吃！'
            },
            // 伸缩刺：过坑落地后
            {
                class: 'SpikeRiseTrap',
                x: 540, y: GROUND_Y - 28, spikeCount: 3, spikeWidth: 16,
                deathReason: '平地上突然冒出尖刺！',
                hintText: '落地别急着冲，前面裂缝会冒刺，先勾引它弹出来！'
            },
        ],

        enemies: [
            { x: 720, y: GROUND_Y - 32, patrolLeft: 640, patrolRight: 820, speed: 1.2 }
        ],

        coins: [
            { x: 180, y: GROUND_Y - 40 },
            { x: 500, y: GROUND_Y - 60 },
            { x: 780, y: GROUND_Y - 40 },
        ],

        springs: [],
        movingPlatforms: [],

        goal: { x: 1060, y: GROUND_Y - 150 - 160 },

        hints: {
            1: '蘑菇别吃、坑跳过去，最后还是推箱子踩高拔旗！',
            2: '暗紫蘑菇绕开；80宽的坑二段跳能过；落地后平地会冒刺先勾引。',
            3: '巡逻小怪可以跳起来踩扁；把木箱推到高台根，踩箱跳上去。',
            4: '路线：绕开毒蘑菇 → 跳过坑 → 勾引伸缩刺 → 踩掉/绕开小怪 → 推箱到台下 → 踩箱登顶拔旗'
        }
    },

    // ============================================================
    // 第3关：夜袭登顶（星夜）—— 砸落云 / 伸缩刺 / 装睡伏兵 + 推箱登顶
    // ============================================================
    {
        name: '第3关：夜袭登顶',
        theme: 'night',
        width: 1150,
        height: CONFIG.GAME_HEIGHT,
        playerStart: { x: 50, y: GROUND_Y - CONFIG.PLAYER_HEIGHT },

        solidBlocks: [
            ground(0, 440),          // 0-440
            ground(520, 360),        // 520-880（440-520坑）
            goalPlatform(880),       // 880-1150 终点高台
        ],

        boxes: [
            { x: 640, y: GROUND_Y - 40 }
        ],

        traps: [
            // 砸落的云：看着是背景白云，靠近砸下（先停一步引它砸空）
            {
                class: 'DeadlyDecorationTrap',
                x: 560, y: GROUND_Y - 180, width: 60, height: 40,
                decoType: 'cloud',
                deathReason: '天上的云居然砸下来了！',
                hintText: '那朵白云是陷阱，走到它下面前先停一下，等它砸完再走！'
            },
            // 伸缩刺
            {
                class: 'SpikeRiseTrap',
                x: 700, y: GROUND_Y - 28, spikeCount: 3, spikeWidth: 16,
                deathReason: '平地上突然冒出尖刺！',
                hintText: '云后面平地还会冒刺，勾引它弹出再跳过！'
            },
        ],

        enemies: [
            // 装睡伏兵：远远在睡觉(zzz)，靠近才暴起冲来（可踩死）
            { x: 770, y: GROUND_Y - 32, behavior: 'ambush', speed: 1.6,
              patrolLeft: 720, patrolRight: 840 }
        ],

        coins: [
            { x: 200, y: GROUND_Y - 40 },
            { x: 600, y: GROUND_Y - 60 },
        ],

        springs: [],
        movingPlatforms: [],

        goal: { x: 1060, y: GROUND_Y - 150 - 160 },

        hints: {
            1: '背景也会骗人：云会砸、看似睡觉的小怪会暴起！',
            2: '走到云下面前先停，引它砸空再走；云后的伸缩刺先勾引；睡觉小怪靠近会冲来，可踩掉。',
            3: '把木箱推到高台根，踩箱跳上旗台拔旗。',
            4: '路线：跳过坑 → 引云砸空 → 勾引伸缩刺 → 踩掉装睡伏兵 → 推箱到台下 → 踩箱登顶'
        }
    },

    // ============================================================
    // 第4关：颠倒迷箱（幽暗洞穴）—— 反向蘑菇 / 坑 / 伸缩刺 / 伏兵 + 推箱登顶
    // ============================================================
    {
        name: '第4关：颠倒迷箱',
        theme: 'cave',
        width: 1150,
        height: CONFIG.GAME_HEIGHT,
        playerStart: { x: 50, y: GROUND_Y - CONFIG.PLAYER_HEIGHT },

        solidBlocks: [
            ground(0, 400),          // 0-400
            ground(480, 400),        // 480-880（400-480坑）
            goalPlatform(880),       // 880-1150 终点高台
        ],

        boxes: [
            { x: 600, y: GROUND_Y - 40 }
        ],

        traps: [
            // 反向蘑菇：吃了左右颠倒5秒（解法：别吃，绕开）
            {
                class: 'NegativeItemTrap',
                x: 240, y: GROUND_Y - 28, width: 28, height: 28,
                effect: 'reverse', effectDuration: 5,
                deathReason: '方向被搞反了，手忙脚乱掉下去了！',
                hintText: '粉色蘑菇会让左右方向颠倒，别吃，绕过去！'
            },
            // 伸缩刺
            {
                class: 'SpikeRiseTrap',
                x: 540, y: GROUND_Y - 28, spikeCount: 3, spikeWidth: 16,
                deathReason: '平地上突然冒出尖刺！',
                hintText: '过坑落地后会冒刺，先勾引再通过！'
            },
        ],

        enemies: [
            { x: 720, y: GROUND_Y - 32, behavior: 'ambush', speed: 1.6,
              patrolLeft: 660, patrolRight: 820 }
        ],

        coins: [
            { x: 180, y: GROUND_Y - 40 },
            { x: 500, y: GROUND_Y - 60 },
            { x: 780, y: GROUND_Y - 40 },
        ],

        springs: [],
        movingPlatforms: [],

        goal: { x: 1060, y: GROUND_Y - 150 - 160 },

        hints: {
            1: '粉色蘑菇会让左右颠倒，最稳的解法是根本别吃！',
            2: '绕开反向蘑菇、跳过坑；落地先勾引伸缩刺；装睡伏兵可以踩掉。',
            3: '把木箱推到高台根，踩箱跳上旗台。',
            4: '路线：绕开反向蘑菇 → 跳过坑 → 勾引伸缩刺 → 踩掉伏兵 → 推箱踩高 → 登顶拔旗'
        }
    },

    // ============================================================
    // 第5关：真假终点（云端天空城）—— 假旗杆 / 伏兵 / 伸缩刺 / 诱饵 + 推箱真终点
    // ============================================================
    {
        name: '第5关：真假终点',
        theme: 'sky',
        width: 1150,
        height: CONFIG.GAME_HEIGHT,
        playerStart: { x: 50, y: GROUND_Y - CONFIG.PLAYER_HEIGHT },

        solidBlocks: [
            ground(0, 900),          // 0-900 主平地
            goalPlatform(900, 250),  // 900-1150 真终点高台（假旗在地面、真旗在高台）
        ],

        boxes: [
            { x: 680, y: GROUND_Y - 40 }  // 推到860墙根，踩箱上真终点高台
        ],

        traps: [
            // 假终点：地面这个旗杆是假的，碰到会倒下砸人，真旗在右边高台上
            {
                class: 'FakeGoalTrap',
                x: 460, y: GROUND_Y - 160, width: 20, height: 160,
                deathReason: '被倒下的旗杆砸到了！',
                hintText: '地上这个旗杆是假的！碰倒它后继续向右，真旗子在高台上。'
            },
            // 诱饵金币头顶隐形砖
            {
                class: 'InvisibleBlockTrap',
                x: 540, y: GROUND_Y - 110, width: 40, height: 40,
                deathReason: '空中凭空冒出砖块把你撞下去了！',
                hintText: '假旗杆后的金币是诱饵，别跳着吃。'
            },
            // 伸缩刺
            {
                class: 'SpikeRiseTrap',
                x: 600, y: GROUND_Y - 28, spikeCount: 3, spikeWidth: 16,
                deathReason: '平地上突然冒出尖刺！',
                hintText: '假旗杆后还有伸缩刺，勾引它弹出再跳过！'
            },
        ],

        enemies: [
            { x: 380, y: GROUND_Y - 32, behavior: 'ambush', speed: 1.6,
              patrolLeft: 320, patrolRight: 440 }
        ],

        coins: [
            { x: 220, y: GROUND_Y - 40 },
            { x: 550, y: GROUND_Y - 70 },   // 诱饵金币
            { x: 760, y: GROUND_Y - 40 },
        ],

        springs: [],
        movingPlatforms: [],

        goal: { x: 1080, y: GROUND_Y - 150 - 160 },

        hints: {
            1: '地上的旗杆是假的，真旗子在最右边的高台上，要推箱子踩上去！',
            2: '装睡伏兵可踩；假旗杆碰了会倒，别慌继续向右；假旗后的金币是诱饵、平地会冒刺。',
            3: '把木箱推到最右边高台墙根，踩箱子跳上高台，才是真终点。',
            4: '路线：踩掉伏兵 → 碰倒假旗杆向右 → 无视诱饵金币、勾引伸缩刺 → 推箱到高台根 → 踩箱登顶 → 真旗通关'
        }
    }
];
