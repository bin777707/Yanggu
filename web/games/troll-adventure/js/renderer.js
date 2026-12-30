// ============================================================
// 渲染器 - 负责背景、瓦片、实体绘制
// ============================================================
const Renderer = {
    ctx: null,
    canvas: null,
    camera: { x: 0, y: 0 },
    bgOffset: 0,
    particles: [],
    screenShake: 0,
    shakeDecay: 0.9,

    init(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.ctx.imageSmoothingEnabled = false;
    },

    resize(gameWidth, gameHeight) {
        this.canvas.width = gameWidth;
        this.canvas.height = gameHeight;
        this.ctx.imageSmoothingEnabled = false;
    },

    // 获取当前关卡主题（缺省回退到默认主题）
    theme(level) {
        return CONFIG.THEMES[(level && level.theme) || CONFIG.DEFAULT_THEME] ||
            CONFIG.THEMES[CONFIG.DEFAULT_THEME];
    },

    // 更新摄像机（跟随玩家）
    updateCamera(player, level) {
        const targetX = player.centerX - CONFIG.GAME_WIDTH / 2;
        const targetY = player.centerY - CONFIG.GAME_HEIGHT / 2;

        // 平滑跟随
        this.camera.x = Utils.lerp(this.camera.x, targetX, 0.1);
        this.camera.y = Utils.lerp(this.camera.y, targetY, 0.1);

        // 边界限制
        this.camera.x = Utils.clamp(this.camera.x, 0, Math.max(0, level.width - CONFIG.GAME_WIDTH));
        this.camera.y = Utils.clamp(this.camera.y, 0, Math.max(0, level.height - CONFIG.GAME_HEIGHT));

        // 背景滚动
        this.bgOffset = this.camera.x * 0.3;
    },

    // 屏幕震动（decay 越小震动结束得越快）
    shake(intensity, decay = 0.9) {
        this.screenShake = Math.max(this.screenShake, intensity);
        this.shakeDecay = decay;
    },

    // 添加粒子效果
    addParticle(x, y, color, count = 8) {
        for (let i = 0; i < count; i++) {
            this.particles.push({
                x, y,
                vx: Utils.randomFloat(-3, 3),
                vy: Utils.randomFloat(-5, -1),
                life: 1,
                decay: Utils.randomFloat(0.02, 0.05),
                size: Utils.randomInt(2, 5),
                color
            });
        }
    },

    updateParticles() {
        for (const p of this.particles) {
            p.x += p.vx;
            p.y += p.vy;
            p.vy += 0.2;
            p.life -= p.decay;
        }
        this.particles = this.particles.filter(p => p.life > 0);

        if (this.screenShake > 0) {
            this.screenShake *= this.shakeDecay;
            if (this.screenShake < 0.1) {
                this.screenShake = 0;
                this.shakeDecay = 0.9;
            }
        }
    },

    // 主渲染函数
    render(game) {
        const ctx = this.ctx;
        const level = game.level;

        ctx.save();

        // 屏幕震动
        if (this.screenShake > 0) {
            ctx.translate(
                Utils.randomFloat(-this.screenShake, this.screenShake),
                Utils.randomFloat(-this.screenShake, this.screenShake)
            );
        }

        // 清屏（天空垂直渐变）
        const theme = this.theme(level);
        const skyGrad = ctx.createLinearGradient(0, 0, 0, CONFIG.GAME_HEIGHT);
        skyGrad.addColorStop(0, theme.skyTop);
        skyGrad.addColorStop(1, theme.skyBottom);
        ctx.fillStyle = skyGrad;
        ctx.fillRect(0, 0, CONFIG.GAME_WIDTH, CONFIG.GAME_HEIGHT);

        // 背景层
        this.renderBackground(ctx, level);

        // 关卡实体
        this.renderLevel(ctx, level);

        // 实体（敌人、陷阱、道具等）
        for (const entity of level.entities) {
            if (entity.active && entity.render) {
                entity.render(ctx, this.camera);
            }
        }

        // 玩家
        if (game.player) {
            game.player.render(ctx, this.camera);
        }

        // 粒子
        this.renderParticles(ctx);

        // 提示可视化
        if (game.hintSystem && game.hintSystem.activeVisual) {
            game.hintSystem.renderVisual(ctx, this.camera);
        }

        ctx.restore();
    },

    // 确定性伪随机（背景装饰用，避免每帧抖动）
    _hash(i, salt = 0) {
        const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
        return v - Math.floor(v);
    },

    // 渲染背景（渐变天空 + 三层视差山丘 + 云 + 主题装饰）
    renderBackground(ctx, level) {
        const T = this.theme(level);
        const GW = CONFIG.GAME_WIDTH, GH = CONFIG.GAME_HEIGHT;
        const GY = CONFIG.GAME_HEIGHT - CONFIG.TILE_SIZE * 2;

        // 夜晚星空（闪烁）
        if (T.decor === 'star') {
            const span = GW + 80;
            for (let i = 0; i < 46; i++) {
                const sx = (((i * 167 - this.camera.x * 0.08) % span) + span) % span - 40;
                const sy = this._hash(i, 1) * GH * 0.62 + 8;
                const tw = 0.5 + 0.5 * Math.sin(performance.now() / 480 + i * 1.7);
                ctx.globalAlpha = 0.35 + 0.6 * tw;
                ctx.fillStyle = '#FFFCE8';
                const r = this._hash(i, 2) * 1.5 + 0.6;
                ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();
            }
            ctx.globalAlpha = 1;
        }

        // 三层圆润山丘（视差由远到近递进）
        const hillLayer = (parallax, step, radius, cy, color) => {
            const off = this.camera.x * parallax;
            ctx.fillStyle = color;
            for (let i = -1; i < GW / step + 2; i++) {
                const sx = i * step - (off % step);
                ctx.beginPath();
                ctx.arc(sx + step / 2, cy, radius, Math.PI, 0);
                ctx.fill();
            }
        };
        hillLayer(0.2, 340, 200, GY + 60, T.far);
        hillLayer(0.4, 250, 140, GY + 70, T.mid);
        hillLayer(0.62, 170, 90, GY + 48, T.near);

        // 云（视差最慢）
        const cloudOff = this.camera.x * 0.15, span = GW + 240;
        ctx.fillStyle = T.cloud;
        for (let i = 0; i < 7; i++) {
            const cx = (((i * 360 - cloudOff) % span) + span) % span - 120;
            const cy = 36 + this._hash(i, 5) * 90;
            this.drawCloud(ctx, cx, cy, 0.75 + this._hash(i, 6) * 0.4);
        }

        // 主题地面装饰
        this.renderGroundDecor(ctx, T, GY);
    },

    // 贴地的主题小装饰（花草 / 仙人掌 / 水晶 / 云团）
    renderGroundDecor(ctx, T, GY) {
        const GW = CONFIG.GAME_WIDTH, step = 130, off = this.camera.x * 0.85;
        for (let i = -1; i < GW / step + 2; i++) {
            const world = i + Math.round(off / step);
            const sx = i * step - (off % step);
            if (this._hash(world, 9) < 0.45) continue;
            const x = sx + 30 + this._hash(world, 10) * 70;
            const y = GY + 2;
            if (T.decor === 'flower') this.drawFlower(ctx, x, y, world);
            else if (T.decor === 'cactus') this.drawCactus(ctx, x, y);
            else if (T.decor === 'crystal') this.drawCrystal(ctx, x, y, world);
            else if (T.decor === 'cloud') {
                ctx.fillStyle = 'rgba(255,255,255,0.65)';
                this.drawCloud(ctx, x, y - 4, 0.5);
            }
        }
    },

    drawFlower(ctx, x, y, seed) {
        ctx.strokeStyle = 'rgba(40,120,50,0.55)';
        ctx.lineWidth = 2; ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, y); ctx.quadraticCurveTo(x - 3, y - 8, x - 5, y - 13);
        ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 3, y - 8, x + 6, y - 12);
        ctx.stroke();
        if (this._hash(seed, 11) > 0.5) {
            const fx = x + 2, fy = y - 15;
            const cols = ['#FF7EB3', '#FFD166', '#FFFFFF'];
            ctx.fillStyle = cols[Math.floor(this._hash(seed, 12) * cols.length)];
            for (let a = 0; a < 5; a++) {
                const ang = a / 5 * Math.PI * 2;
                ctx.beginPath();
                ctx.arc(fx + Math.cos(ang) * 3, fy + Math.sin(ang) * 3, 2, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.fillStyle = '#FFE08A';
            ctx.beginPath(); ctx.arc(fx, fy, 2, 0, Math.PI * 2); ctx.fill();
        }
    },

    drawCactus(ctx, x, y) {
        ctx.fillStyle = '#46996A';
        ctx.fillRect(x - 3.5, y - 20, 7, 20);
        ctx.fillRect(x - 9, y - 15, 5, 4); ctx.fillRect(x - 9, y - 15, 3, 10);
        ctx.fillRect(x + 4, y - 12, 5, 4); ctx.fillRect(x + 6, y - 12, 3, 8);
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.fillRect(x - 2.5, y - 18, 1.6, 16);
    },

    drawCrystal(ctx, x, y, seed) {
        ctx.fillStyle = this._hash(seed, 13) > 0.5 ? '#7FE3DA' : '#B79CFF';
        ctx.beginPath();
        ctx.moveTo(x, y); ctx.lineTo(x - 4, y - 12); ctx.lineTo(x, y - 18);
        ctx.lineTo(x + 4, y - 12); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.4)';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 1.5, y - 12); ctx.lineTo(x, y - 17); ctx.closePath(); ctx.fill();
    },

    drawCloud(ctx, x, y, scale) {
        ctx.beginPath();
        ctx.arc(x, y, 15 * scale, 0, Math.PI * 2);
        ctx.arc(x + 20 * scale, y - 6 * scale, 19 * scale, 0, Math.PI * 2);
        ctx.arc(x + 41 * scale, y, 15 * scale, 0, Math.PI * 2);
        ctx.arc(x + 20 * scale, y + 6 * scale, 15 * scale, 0, Math.PI * 2);
        ctx.fill();
    },

    // 渲染关卡地形
    renderLevel(ctx, level) {
        const T = this.theme(level);
        for (const block of level.solidBlocks) {
            const screenX = block.x - this.camera.x;
            const screenY = block.y - this.camera.y;

            // 视野裁剪
            if (screenX + block.width < 0 || screenX > CONFIG.GAME_WIDTH ||
                screenY + block.height < 0 || screenY > CONFIG.GAME_HEIGHT) continue;

            if (block.type === 'ground') {
                // 土壤主体
                ctx.fillStyle = T.ground;
                ctx.fillRect(screenX, screenY, block.width, block.height);

                // 土壤小石子（确定性分布）
                ctx.fillStyle = T.groundDark;
                for (let i = 10; i < block.width; i += 26) {
                    for (let j = 26; j < block.height; j += 30) {
                        const h = this._hash(Math.floor(block.x + i) + j * 13, 3);
                        if (h > 0.45) {
                            ctx.beginPath();
                            ctx.arc(screenX + i + ((h * 8) | 0), screenY + j, 2.2, 0, Math.PI * 2);
                            ctx.fill();
                        }
                    }
                }

                // 仅在暴露的顶面铺草皮（上方无相邻地面块）
                const hasAbove = level.solidBlocks.some(b => b !== block && b.type === 'ground' &&
                    block.x < b.x + b.width - 1 && block.x + block.width > b.x + 1 &&
                    b.y + b.height >= block.y - 2 && b.y <= block.y + 1);
                if (!hasAbove) {
                    // 圆润草尖
                    ctx.fillStyle = T.groundTop;
                    for (let gx = 7; gx < block.width; gx += 18) {
                        ctx.beginPath();
                        ctx.arc(screenX + gx, screenY + 1, 3.2, Math.PI, 0);
                        ctx.fill();
                    }
                    ctx.fillRect(screenX, screenY, block.width, 10);
                    ctx.fillStyle = T.groundTopDark;
                    ctx.fillRect(screenX, screenY + 10, block.width, 3);
                    ctx.fillStyle = 'rgba(255,255,255,0.32)';
                    ctx.fillRect(screenX, screenY, block.width, 2);
                }
            } else if (block.type === 'brick') {
                // 糖果砖块：主体 + 高光 + 底阴影 + 描边 + 砖缝
                ctx.fillStyle = T.brick;
                ctx.fillRect(screenX, screenY, block.width, block.height);
                ctx.fillStyle = 'rgba(255,255,255,0.28)';
                ctx.fillRect(screenX, screenY, block.width, 3);
                ctx.fillStyle = 'rgba(0,0,0,0.14)';
                ctx.fillRect(screenX, screenY + block.height - 3, block.width, 3);
                ctx.strokeStyle = T.brickDark;
                ctx.lineWidth = 2;
                ctx.strokeRect(screenX + 1, screenY + 1, block.width - 2, block.height - 2);
                ctx.beginPath();
                for (let i = 1; i < block.width / 20; i++) {
                    ctx.moveTo(screenX + i * 20, screenY);
                    ctx.lineTo(screenX + i * 20, screenY + block.height);
                }
                ctx.moveTo(screenX, screenY + block.height / 2);
                ctx.lineTo(screenX + block.width, screenY + block.height / 2);
                ctx.stroke();
            } else {
                ctx.fillStyle = T.brick;
                ctx.fillRect(screenX, screenY, block.width, block.height);
                ctx.strokeStyle = T.brickDark;
                ctx.lineWidth = 2;
                ctx.strokeRect(screenX + 1, screenY + 1, block.width - 2, block.height - 2);
            }
        }
    },

    // 渲染粒子
    renderParticles(ctx) {
        for (const p of this.particles) {
            ctx.globalAlpha = p.life;
            ctx.fillStyle = p.color;
            ctx.fillRect(p.x - this.camera.x - p.size / 2, p.y - this.camera.y - p.size / 2, p.size, p.size);
        }
        ctx.globalAlpha = 1;
    },

    // 渲染文字（像素风）
    drawText(ctx, text, x, y, size = 16, color = '#fff', align = 'left') {
        ctx.font = `bold ${size}px "Courier New", monospace`;
        ctx.textAlign = align;
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#000';
        ctx.fillText(text, x + 2, y + 2);
        ctx.fillStyle = color;
        ctx.fillText(text, x, y);
    },

    // 渐入效果
    fadeIn(alpha) {
        this.ctx.fillStyle = `rgba(0,0,0,${1 - alpha})`;
        this.ctx.fillRect(0, 0, CONFIG.GAME_WIDTH, CONFIG.GAME_HEIGHT);
    },

    // 渐出效果
    fadeOut(alpha) {
        this.ctx.fillStyle = `rgba(0,0,0,${alpha})`;
        this.ctx.fillRect(0, 0, CONFIG.GAME_WIDTH, CONFIG.GAME_HEIGHT);
    }
};
