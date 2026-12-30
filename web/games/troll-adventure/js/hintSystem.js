// ============================================================
// 提示系统 - 分级提示 + 可视化指引
// ============================================================
const HintSystem = {
    currentLevel: 0,
    hintLevel: 0,  // 0=未使用, 1-4=提示等级
    activeVisual: false,
    visualType: null,
    visualData: null,
    visualTimer: 0,
    game: null,

    init(game) {
        this.game = game;
    },

    setLevel(levelIndex) {
        this.currentLevel = levelIndex;
        this.hintLevel = 0;
        this.activeVisual = false;
        this.visualType = null;
        this.visualData = null;
    },

    // 使用提示券，返回提示文本
    useHint() {
        if (Storage.useHintTicket()) {
            this.hintLevel = Math.min(4, this.hintLevel + 1);
            this.activateVisual();
            AudioManager.playHint();
            return this.getCurrentHintText();
        }
        return null;
    },

    // 获取当前提示文本
    getCurrentHintText() {
        const level = LEVELS[this.currentLevel];
        if (level && level.hints && level.hints[this.hintLevel]) {
            return level.hints[this.hintLevel];
        }
        return '小心前方有陷阱！';
    },

    // 获取下一级提示文本（预览）
    getNextHintText() {
        const nextLevel = Math.min(4, this.hintLevel + 1);
        const level = LEVELS[this.currentLevel];
        if (level && level.hints && level.hints[nextLevel]) {
            return level.hints[nextLevel];
        }
        return null;
    },

    // 激活可视化提示
    activateVisual() {
        const level = LEVELS[this.currentLevel];
        if (!level) return;

        this.activeVisual = true;
        this.visualTimer = 8; // 显示8秒

        switch (this.hintLevel) {
            case 1:
                // 区域警告 - 在最危险的陷阱位置显示闪烁箭头
                this.visualType = 'arrow';
                this.visualData = this.findMostDangerousTrap(level);
                break;
            case 2:
                // 范围显示 - 显示所有陷阱的触发范围
                this.visualType = 'range';
                this.visualData = level.traps.filter(t => t.class && t.class !== 'Enemy');
                break;
            case 3:
                // 安全路线 - 画出安全路径
                this.visualType = 'path';
                this.visualData = this.generateSafePath(level);
                break;
            case 4:
                // 操作演示 - 显示关键操作点
                this.visualType = 'demo';
                this.visualData = this.generateDemoPoints(level);
                break;
        }
    },

    // 找到最危险的陷阱（第一个陷阱）
    findMostDangerousTrap(level) {
        for (const trap of level.traps) {
            if (trap.x !== undefined && trap.y !== undefined) {
                return { x: trap.x, y: trap.y, width: trap.width || 40, height: trap.height || 40 };
            }
        }
        return null;
    },

    // 生成安全路径点（简化版：关键平台和跳跃点）
    generateSafePath(level) {
        const points = [];
        // 起点
        points.push({ x: level.playerStart.x + 20, y: level.playerStart.y + 20 });
        // 收集所有平台和地面的顶部点
        for (const block of level.solidBlocks) {
            if (block.type === 'brick' || block.y < GROUND_Y) {
                points.push({ x: block.x + block.width / 2, y: block.y });
            }
        }
        // 终点
        if (level.goal) {
            points.push({ x: level.goal.x + 10, y: level.goal.y + 80 });
        }
        return points;
    },

    // 生成操作演示点
    generateDemoPoints(level) {
        const points = [];
        let x = level.playerStart.x + 100;
        // 在每个坑前标记跳跃点
        const grounds = level.solidBlocks.filter(b => b.type === 'ground').sort((a, b) => a.x - b.x);
        for (let i = 0; i < grounds.length - 1; i++) {
            const gapStart = grounds[i].x + grounds[i].width;
            points.push({
                x: gapStart - 30,
                y: GROUND_Y - 20,
                action: 'jump',
                label: '跳!'
            });
        }
        return points;
    },

    update(dt) {
        if (this.activeVisual) {
            this.visualTimer -= dt;
            if (this.visualTimer <= 0) {
                this.activeVisual = false;
            }
        }
    },

    // 渲染可视化提示
    renderVisual(ctx, camera) {
        if (!this.activeVisual || !this.visualData) return;

        const time = Date.now() / 1000;
        const blink = Math.sin(time * 4) > 0;

        switch (this.visualType) {
            case 'arrow':
                this.renderArrow(ctx, camera, this.visualData, blink);
                break;
            case 'range':
                this.renderRange(ctx, camera, this.visualData, blink);
                break;
            case 'path':
                this.renderPath(ctx, camera, this.visualData, time);
                break;
            case 'demo':
                this.renderDemo(ctx, camera, this.visualData, blink);
                break;
        }
    },

    renderArrow(ctx, camera, data, blink) {
        if (!data) return;
        const x = data.x - camera.x + data.width / 2;
        const y = data.y - camera.y - 40;

        if (blink) {
            ctx.fillStyle = '#ff0000';
            ctx.font = 'bold 32px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('⚠️', x, y);
            ctx.fillStyle = '#ff0000';
            ctx.font = 'bold 14px sans-serif';
            ctx.fillText('危险!', x, y + 20);
        }
    },

    renderRange(ctx, camera, traps, blink) {
        if (!blink) return;
        ctx.fillStyle = 'rgba(255, 0, 0, 0.2)';
        ctx.strokeStyle = 'rgba(255, 0, 0, 0.6)';
        ctx.lineWidth = 2;
        for (const trap of traps) {
            if (trap.x !== undefined && trap.y !== undefined) {
                const x = trap.x - camera.x;
                const y = trap.y - camera.y;
                const w = trap.width || 40;
                const h = trap.height || 40;
                ctx.fillRect(x, y, w, h);
                ctx.strokeRect(x, y, w, h);
            }
        }
    },

    renderPath(ctx, camera, points, time) {
        if (!points || points.length < 2) return;
        ctx.strokeStyle = 'rgba(0, 255, 0, 0.6)';
        ctx.lineWidth = 4;
        ctx.setLineDash([10, 5]);
        ctx.lineDashOffset = -time * 30;
        ctx.beginPath();
        for (let i = 0; i < points.length; i++) {
            const x = points[i].x - camera.x;
            const y = points[i].y - camera.y;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // 路径点
        for (const p of points) {
            ctx.fillStyle = '#00ff00';
            ctx.beginPath();
            ctx.arc(p.x - camera.x, p.y - camera.y, 5, 0, Math.PI * 2);
            ctx.fill();
        }
    },

    renderDemo(ctx, camera, points, blink) {
        if (!blink) return;
        for (const p of points) {
            const x = p.x - camera.x;
            const y = p.y - camera.y;
            ctx.fillStyle = '#ffff00';
            ctx.font = 'bold 20px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(p.label || '跳!', x, y);
            // 向上箭头
            ctx.beginPath();
            ctx.moveTo(x, y - 25);
            ctx.lineTo(x - 8, y - 15);
            ctx.lineTo(x + 8, y - 15);
            ctx.closePath();
            ctx.fill();
        }
    },

    // 重置
    reset() {
        this.hintLevel = 0;
        this.activeVisual = false;
        this.visualType = null;
        this.visualData = null;
    }
};
