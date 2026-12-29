// ============================================================
// 实体基类
// ============================================================
class Entity {
    constructor(x, y, width, height) {
        this.x = x;
        this.y = y;
        this.width = width;
        this.height = height;
        this.vx = 0;
        this.vy = 0;
        this.active = true;
        this.type = 'entity';
    }

    get left() { return this.x; }
    get right() { return this.x + this.width; }
    get top() { return this.y; }
    get bottom() { return this.y + this.height; }
    get centerX() { return this.x + this.width / 2; }
    get centerY() { return this.y + this.height / 2; }

    update(dt, game) {}
    render(ctx, camera) {}
}

// ============================================================
// 玩家
// ============================================================
class Player extends Entity {
    constructor(x, y) {
        super(x, y, CONFIG.PLAYER_WIDTH, CONFIG.PLAYER_HEIGHT);
        this.type = 'player';
        this.facing = 1; // 1右 -1左
        this.onGround = false;
        this.jumpCount = 0;
        this.maxJumps = CONFIG.PLAYER_MAX_JUMPS;
        this.isDead = false;
        this.deathTimer = 0;
        this.invincible = false;
        this.invincibleTimer = 0;
        this.animFrame = 0;
        this.animTimer = 0;
        this.squash = 1; // 挤压动画
        this.negativeEffect = null; // 负向道具效果
        this.negativeTimer = 0;
        this.spawnX = x;
        this.spawnY = y;
        this.coins = 0;
    }

    reset() {
        this.x = this.spawnX;
        this.y = this.spawnY;
        this.vx = 0;
        this.vy = 0;
        this.isDead = false;
        this.deathTimer = 0;
        this.onGround = false;
        this.facing = 1;
        this.negativeEffect = null;
        this.negativeTimer = 0;
        this.invincible = false;
        this.invincibleTimer = 0;
    }

    update(dt, game) {
        if (this.isDead) {
            this.deathTimer += dt;
            this.vy += CONFIG.GRAVITY * 0.5;
            this.y += this.vy;
            return;
        }

        // 负向效果计时
        if (this.negativeEffect && this.negativeTimer > 0) {
            this.negativeTimer -= dt;
            if (this.negativeTimer <= 0) {
                this.negativeEffect = null;
            }
        }

        // 无敌计时
        if (this.invincible) {
            this.invincibleTimer -= dt;
            if (this.invincibleTimer <= 0) {
                this.invincible = false;
            }
        }

        // 水平移动
        let speed = CONFIG.PLAYER_SPEED;
        if (this.negativeEffect === 'slow') speed *= 0.5;
        if (this.negativeEffect === 'fast') speed *= 1.8;

        let moveDir = 0;
        if (Input.left) moveDir -= 1;
        if (Input.right) moveDir += 1;

        // 反向操作效果
        if (this.negativeEffect === 'reverse') moveDir *= -1;

        this.vx = moveDir * speed;
        if (moveDir !== 0) this.facing = moveDir;

        // 跳跃
        if (Input.jumpPressed && this.jumpCount < this.maxJumps) {
            const isDoubleJump = this.jumpCount >= 1;
            this.vy = isDoubleJump ? CONFIG.PLAYER_DOUBLE_JUMP_FORCE : CONFIG.PLAYER_JUMP_FORCE;
            this.jumpCount++;
            this.onGround = false;
            this.squash = isDoubleJump ? 0.6 : 0.7;

            if (isDoubleJump) {
                // 二段跳：更高音调音效 + 空中粒子环
                AudioManager.playDoubleJump();
                if (game && game.settings.vibrate) Utils.vibrate(20);
                // 生成二段跳粒子环（青色）
                if (typeof Renderer !== 'undefined') {
                    for (let i = 0; i < 8; i++) {
                        const angle = (i / 8) * Math.PI * 2;
                        Renderer.particles.push({
                            x: this.centerX,
                            y: this.centerY,
                            vx: Math.cos(angle) * 2.5,
                            vy: Math.sin(angle) * 1.5,
                            life: 1,
                            decay: 0.06,
                            size: 3,
                            color: '#7DF9FF'
                        });
                    }
                }
            } else {
                AudioManager.playJump();
                if (game && game.settings.vibrate) Utils.vibrate(30);
            }
        }

        // 可变跳跃高度（松开跳跃键时减速上升）
        if (!Input.jumpHeld && this.vy < 0) {
            this.vy *= 0.85;
        }

        // 重力
        this.vy += CONFIG.GRAVITY;
        if (this.vy > CONFIG.MAX_FALL_SPEED) this.vy = CONFIG.MAX_FALL_SPEED;

        // 重力翻转效果
        if (this.negativeEffect === 'gravity_flip') {
            this.vy = -this.vy;
        }

        // 移动 + 碰撞
        this.moveAndCollide(game);

        // 动画
        this.animTimer += dt;
        if (this.animTimer > 0.1) {
            this.animTimer = 0;
            this.animFrame = (this.animFrame + 1) % 4;
        }

        // 挤压恢复
        this.squash = Utils.lerp(this.squash, 1, 0.2);

        // 掉出地图
        if (this.y > game.level.height + 200) {
            this.die('掉进了深渊', game);
        }
    }

    moveAndCollide(game) {
        const level = game.level;

        // 水平移动
        this.x += this.vx;
        // 水平碰撞
        for (const block of level.solidBlocks) {
            if (Utils.rectCollision(this, block)) {
                if (this.vx > 0) {
                    this.x = block.x - this.width;
                } else if (this.vx < 0) {
                    this.x = block.x + block.width;
                }
                this.vx = 0;
            }
        }

        // 可推箱子：同层时水平推动（站在箱子顶上时不推）
        if (level.boxes) {
            for (const box of level.boxes) {
                if (!box.active) continue;
                if (Utils.rectCollision(this, box) && this.bottom > box.top + 8) {
                    if (this.vx > 0) { box.tryMoveX(this.vx, level); this.x = box.x - this.width; }
                    else if (this.vx < 0) { box.tryMoveX(this.vx, level); this.x = box.x + box.width; }
                }
            }
        }

        // 垂直移动
        this.y += this.vy;
        this.onGround = false;

        for (const block of level.solidBlocks) {
            if (Utils.rectCollision(this, block)) {
                if (this.vy > 0) {
                    this.y = block.y - this.height;
                    this.vy = 0;
                    this.onGround = true;
                    this.jumpCount = 0;
                    if (this.squash > 0.9) this.squash = 0.85;
                } else if (this.vy < 0) {
                    this.y = block.y + block.height;
                    this.vy = 0;
                    // 顶到方块的效果由陷阱系统处理
                }
            }
        }

        // 移动平台碰撞
        for (const platform of level.movingPlatforms) {
            if (platform.active && Utils.rectCollision(this, platform)) {
                if (this.vy > 0 && this.bottom - this.vy <= platform.top + 5) {
                    this.y = platform.y - this.height;
                    this.vy = 0;
                    this.onGround = true;
                    this.jumpCount = 0;
                    // 跟随平台移动
                    this.x += platform.vx;
                }
            }
        }

        // 可推箱子：下落时踩上去垫高，上跳时被箱底挡住
        if (level.boxes) {
            for (const box of level.boxes) {
                if (!box.active) continue;
                if (Utils.rectCollision(this, box)) {
                    if (this.vy > 0 && this.bottom - this.vy <= box.top + 6) {
                        this.y = box.y - this.height;
                        this.vy = 0;
                        this.onGround = true;
                        this.jumpCount = 0;
                        if (this.squash > 0.9) this.squash = 0.85;
                    } else if (this.vy < 0) {
                        this.y = box.y + box.height;
                        this.vy = 0;
                    }
                }
            }
        }

        // 边界限制
        if (this.x < 0) this.x = 0;
        if (this.x + this.width > level.width) this.x = level.width - this.width;
    }

    die(reason, game) {
        if (this.isDead || this.invincible) return;
        this.isDead = true;
        this.deathTimer = 0;
        this.vy = -8;
        this.vx = 0;
        AudioManager.playDeath();
        if (game && game.settings.vibrate) Utils.vibrate([50, 30, 80]);
        if (game) {
            game.onPlayerDeath(reason);
        }
    }

    applyNegativeEffect(effect, duration) {
        this.negativeEffect = effect;
        this.negativeTimer = duration;
        AudioManager.playTrap();
    }

    render(ctx, camera) {
        const screenX = this.x - camera.x;
        const screenY = this.y - camera.y;

        // 无敌闪烁
        if (this.invincible && Math.floor(this.invincibleTimer * 10) % 2 === 0) {
            return;
        }

        ctx.save();
        ctx.translate(screenX + this.width / 2, screenY + this.height);
        ctx.scale(this.facing, 1);
        ctx.scale(1 / this.squash, this.squash);

        const w = this.width;
        const h = this.height;
        const moving = this.onGround && Math.abs(this.vx) > 0.2;
        const walk = (this.animFrame || 0) * 0.9;
        const legSwing = moving ? Math.sin(walk) * 3 : 0;
        const bob = moving ? Math.abs(Math.sin(walk)) * 1.3 : 0;

        // 粉猪配色，死亡变灰
        const bodyColor = this.isDead ? '#C9CFD8' : '#F8AEC4';
        const darkColor = this.isDead ? '#AEB5BF' : '#ED8CAE';
        const earInner = this.isDead ? '#B9C0CB' : '#F486AC';
        const snoutColor = this.isDead ? '#B9C0CB' : '#F69BBA';

        // 圆角矩形辅助
        const rr = (x, y, rw, rh, r) => {
            ctx.beginPath();
            ctx.moveTo(x + r, y);
            ctx.arcTo(x + rw, y, x + rw, y + rh, r);
            ctx.arcTo(x + rw, y + rh, x, y + rh, r);
            ctx.arcTo(x, y + rh, x, y, r);
            ctx.arcTo(x, y, x + rw, y, r);
            ctx.closePath();
        };

        // 小短腿（先画，藏在身体后）
        ctx.fillStyle = darkColor;
        rr(-11 + legSwing, -6, 8, 8, 3); ctx.fill();
        rr(4 - legSwing, -6, 8, 8, 3); ctx.fill();
        // 小蹄子
        ctx.fillStyle = this.isDead ? '#9AA1AB' : '#D86B8E';
        rr(-11 + legSwing, 0, 8, 3, 1.5); ctx.fill();
        rr(4 - legSwing, 0, 8, 3, 1.5); ctx.fill();

        // 卷尾巴（在后侧）
        if (!this.isDead) {
            ctx.strokeStyle = darkColor;
            ctx.lineWidth = 2;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.arc(-15, -21 + bob, 3.6, 0.3, Math.PI * 1.8);
            ctx.stroke();
        }

        // 垂耳朵
        const drawEar = (cx, rot) => {
            ctx.save();
            ctx.translate(cx, -31 + bob);
            ctx.rotate(rot);
            ctx.fillStyle = bodyColor;
            ctx.strokeStyle = darkColor;
            ctx.lineWidth = 1.4;
            rr(-5, -10, 10, 12, 4); ctx.fill(); ctx.stroke();
            ctx.fillStyle = earInner;
            rr(-2.5, -7, 5, 7, 2.5); ctx.fill();
            ctx.restore();
        };
        drawEar(-9, -0.32);
        drawEar(9, 0.32);

        // 圆胖身体
        rr(-w / 2 + 1, -h + 2 + bob, w - 2, h - 2, 13);
        ctx.fillStyle = bodyColor;
        ctx.fill();
        ctx.strokeStyle = darkColor;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        // 浅色肚皮
        ctx.fillStyle = this.isDead ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.32)';
        ctx.beginPath();
        ctx.ellipse(-1, -10 + bob, 9, 8, 0, 0, Math.PI * 2);
        ctx.fill();

        // 腮红
        if (!this.isDead) {
            ctx.fillStyle = 'rgba(240,110,150,0.4)';
            ctx.beginPath(); ctx.ellipse(-8, -15 + bob, 3, 2.2, 0, 0, Math.PI * 2); ctx.fill();
        }

        // 眼睛
        const eyeY = -25 + bob;
        const lookX = moving ? 1 : 0.5;
        const blinkCycle = (performance.now() / 1000) % 2.6;
        const blinking = !this.isDead && blinkCycle > 2.45;
        if (this.isDead) {
            ctx.strokeStyle = '#565D68';
            ctx.lineWidth = 2.2;
            ctx.lineCap = 'round';
            for (const ex of [-4, 4]) {
                ctx.beginPath();
                ctx.moveTo(ex - 2.6, eyeY - 2.6); ctx.lineTo(ex + 2.6, eyeY + 2.6);
                ctx.moveTo(ex + 2.6, eyeY - 2.6); ctx.lineTo(ex - 2.6, eyeY + 2.6);
                ctx.stroke();
            }
        } else if (blinking) {
            ctx.strokeStyle = '#5A3A48';
            ctx.lineWidth = 1.7;
            ctx.lineCap = 'round';
            for (const ex of [-4, 4]) {
                ctx.beginPath();
                ctx.moveTo(ex - 2.6, eyeY); ctx.lineTo(ex + 2.6, eyeY);
                ctx.stroke();
            }
        } else {
            for (const ex of [-4, 4]) {
                ctx.fillStyle = '#43303C';
                ctx.beginPath(); ctx.ellipse(ex + lookX, eyeY, 2.7, 3.4, 0, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = '#FFFFFF';
                ctx.beginPath(); ctx.arc(ex + lookX + 0.9, eyeY - 1.2, 0.95, 0, Math.PI * 2); ctx.fill();
            }
        }

        // 猪鼻盘（前突）
        const snX = 9, snY = -17 + bob;
        ctx.fillStyle = snoutColor;
        ctx.beginPath();
        ctx.ellipse(snX + 1.5, snY, 7.2, 5.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = darkColor;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        if (!this.isDead) {
            ctx.fillStyle = '#B04A6E';
            ctx.beginPath();
            ctx.ellipse(snX - 0.5, snY - 0.6, 1.4, 2.1, 0, 0, Math.PI * 2);
            ctx.ellipse(snX + 4, snY - 0.6, 1.4, 2.1, 0, 0, Math.PI * 2);
            ctx.fill();
        }

        // 嘴巴
        if (!this.isDead) {
            ctx.strokeStyle = '#5A3A48';
            ctx.lineWidth = 1.5;
            ctx.lineCap = 'round';
            if (this.negativeEffect || !this.onGround) {
                ctx.fillStyle = '#8A4258';
                ctx.beginPath(); ctx.ellipse(5, -10 + bob, 2.2, 2.6, 0, 0, Math.PI * 2); ctx.fill();
            } else {
                ctx.beginPath();
                ctx.arc(5, -12 + bob, 2.6, 0.3, Math.PI - 0.3);
                ctx.stroke();
            }
        }

        ctx.restore();

        // 负向效果指示器
        if (this.negativeEffect && !this.isDead) {
            ctx.fillStyle = '#ff00ff';
            ctx.font = 'bold 12px sans-serif';
            ctx.textAlign = 'center';
            const effectNames = {
                slow: '减速', fast: '加速', reverse: '反向', gravity_flip: '反重力'
            };
            ctx.fillText(effectNames[this.negativeEffect] || this.negativeEffect,
                screenX + this.width / 2, screenY - 8);
        }
    }
}

// ============================================================
// 敌人
// ============================================================
class Enemy extends Entity {
    constructor(x, y, options = {}) {
        super(x, y, options.width || 32, options.height || 32);
        this.type = 'enemy';
        this.patrolLeft = options.patrolLeft || x - 100;
        this.patrolRight = options.patrolRight || x + 100;
        this.speed = options.speed || 1.5;
        this.direction = options.direction || -1;
        this.behavior = options.behavior || 'patrol'; // patrol, chase, ambush, static
        this.ambushTriggered = false;
        this.ambushDelay = options.ambushDelay || 0;
        this.animFrame = 0;
        this.animTimer = 0;
        this.color = options.color || CONFIG.COLORS.enemy;
        this.dead = false;
        this.deathTimer = 0;
        this.canBeStomped = options.canBeStomped !== false;
        this.jumpForce = options.jumpForce || -10;
    }

    update(dt, game) {
        if (this.dead) {
            this.deathTimer += dt;
            if (this.deathTimer > 0.5) this.active = false;
            return;
        }

        const player = game.player;

        switch (this.behavior) {
            case 'patrol':
                this.vx = this.direction * this.speed;
                if (this.x <= this.patrolLeft) this.direction = 1;
                if (this.x >= this.patrolRight) this.direction = -1;
                break;

            case 'chase':
                if (player && !player.isDead) {
                    const dx = player.centerX - this.centerX;
                    this.direction = dx > 0 ? 1 : -1;
                    this.vx = this.direction * this.speed * 1.2;
                }
                break;

            case 'ambush':
                if (!this.ambushTriggered) {
                    this.vx = 0;
                    // 玩家进入范围时触发
                    if (player && Math.abs(player.centerX - this.centerX) < 150 &&
                        Math.abs(player.centerY - this.centerY) < 100) {
                        this.ambushTriggered = true;
                        AudioManager.playTrap();
                    }
                } else {
                    if (this.ambushDelay > 0) {
                        this.ambushDelay -= dt;
                        this.vx = 0;
                    } else {
                        const dx = player.centerX - this.centerX;
                        this.direction = dx > 0 ? 1 : -1;
                        this.vx = this.direction * this.speed * 2;
                        this.vy = this.jumpForce;
                        this.behavior = 'chase';
                    }
                }
                break;

            case 'static':
                this.vx = 0;
                break;
        }

        // 重力
        this.vy += CONFIG.GRAVITY;
        if (this.vy > CONFIG.MAX_FALL_SPEED) this.vy = CONFIG.MAX_FALL_SPEED;

        // 移动
        this.x += this.vx;
        this.y += this.vy;

        // 地面碰撞
        for (const block of game.level.solidBlocks) {
            if (Utils.rectCollision(this, block)) {
                if (this.vy > 0) {
                    this.y = block.y - this.height;
                    this.vy = 0;
                } else if (this.vy < 0) {
                    this.y = block.y + block.height;
                    this.vy = 0;
                }
            }
        }

        // 掉出地图
        if (this.y > game.level.height + 100) {
            this.active = false;
        }

        // 动画
        this.animTimer += dt;
        if (this.animTimer > 0.15) {
            this.animTimer = 0;
            this.animFrame = (this.animFrame + 1) % 2;
        }

        // 与玩家碰撞
        if (player && !player.isDead && Utils.rectCollision(this, player)) {
            // 踩头
            if (this.canBeStomped && player.vy > 0 && player.bottom - player.vy <= this.top + 8) {
                this.die();
                player.vy = -8;
                player.jumpCount = 0;
                AudioManager.playTrap();
            } else {
                player.die('被敌人碰到了', game);
            }
        }
    }

    die() {
        this.dead = true;
        this.deathTimer = 0;
        this.vy = -5;
    }

    render(ctx, camera) {
        const screenX = this.x - camera.x;
        const screenY = this.y - camera.y;

        ctx.save();

        if (this.dead) {
            ctx.globalAlpha = Math.max(0, 1 - this.deathTimer * 2);
            ctx.translate(screenX + this.width / 2, screenY + this.height / 2);
            ctx.rotate(this.deathTimer * 5);
            ctx.translate(-this.width / 2, -this.height / 2);
        } else {
            ctx.translate(screenX, screenY);
        }

        const w = this.width, h = this.height;
        const cx = w / 2;
        const sleeping = !this.dead && this.behavior === 'ambush' && !this.ambushTriggered;
        const angry = !this.dead && (this.behavior === 'chase' ||
            (this.behavior === 'ambush' && this.ambushTriggered));
        const sq = this.dead ? 0 : (this.animFrame === 0 ? 0 : 1.6);
        const bodyTop = sleeping ? h * 0.42 : (2 + sq);
        const bodyH = h - bodyTop;

        // 史莱姆身体外形（顶部与两侧圆润、底部贴地平）
        const bodyPath = () => {
            const x = 2, bw = w - 4, r = bw / 2;
            ctx.beginPath();
            ctx.moveTo(x, bodyTop + r);
            ctx.arcTo(x, bodyTop, x + bw, bodyTop, r);
            ctx.arcTo(x + bw, bodyTop, x + bw, bodyTop + bodyH, r);
            ctx.lineTo(x + bw, bodyTop + bodyH);
            ctx.lineTo(x, bodyTop + bodyH);
            ctx.closePath();
        };

        // 地面投影
        if (!this.dead) {
            ctx.fillStyle = 'rgba(0,0,0,0.16)';
            ctx.beginPath();
            ctx.ellipse(cx, h + 2, w * 0.4, 3.6, 0, 0, Math.PI * 2);
            ctx.fill();
        }

        // 身体
        bodyPath();
        ctx.fillStyle = this.color;
        ctx.fill();
        // 身体描边（深色）
        bodyPath();
        ctx.strokeStyle = 'rgba(0,0,0,0.22)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        // 顶部果冻高光
        ctx.fillStyle = 'rgba(255,255,255,0.30)';
        ctx.beginPath();
        ctx.ellipse(cx - 4, bodyTop + bodyH * 0.28, w * 0.18, bodyH * 0.14, -0.3, 0, Math.PI * 2);
        ctx.fill();

        if (!this.dead) {
            const look = this.direction > 0 ? 1.6 : -1.6;
            const eyeY = bodyTop + bodyH * 0.42;
            if (sleeping) {
                // 装睡：闭眼弧线 + Z
                ctx.strokeStyle = '#3a1414';
                ctx.lineWidth = 1.8;
                ctx.lineCap = 'round';
                for (const ex of [cx - 6, cx + 6]) {
                    ctx.beginPath();
                    ctx.arc(ex, eyeY, 3.2, 0.15, Math.PI - 0.15);
                    ctx.stroke();
                }
                if (Math.floor(performance.now() / 700) % 2 === 0) {
                    ctx.fillStyle = 'rgba(255,255,255,0.85)';
                    ctx.font = 'bold 10px sans-serif';
                    ctx.textAlign = 'left';
                    ctx.fillText('z', w - 4, bodyTop - 2);
                }
            } else {
                // 眼白
                for (const ex of [cx - 6, cx + 6]) {
                    ctx.fillStyle = '#fff';
                    ctx.beginPath();
                    ctx.ellipse(ex, eyeY, 4.2, angry ? 4.6 : 5, 0, 0, Math.PI * 2);
                    ctx.fill();
                    // 瞳孔
                    ctx.fillStyle = angry ? '#B00020' : '#222';
                    ctx.beginPath();
                    ctx.arc(ex + look, eyeY + 0.5, angry ? 2.1 : 2.6, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.fillStyle = '#fff';
                    ctx.beginPath();
                    ctx.arc(ex + look + 0.8, eyeY - 0.8, 0.9, 0, Math.PI * 2);
                    ctx.fill();
                }
                // 怒眉
                if (angry) {
                    ctx.strokeStyle = '#3a1414';
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.moveTo(cx - 10, eyeY - 6); ctx.lineTo(cx - 3, eyeY - 3.5);
                    ctx.moveTo(cx + 10, eyeY - 6); ctx.lineTo(cx + 3, eyeY - 3.5);
                    ctx.stroke();
                }
                // 嘴 + 尖牙
                const mouthY = bodyTop + bodyH * 0.72;
                ctx.fillStyle = '#3a1414';
                ctx.beginPath();
                ctx.ellipse(cx, mouthY, 6, angry ? 4 : 3, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#fff';
                for (let i = -1; i <= 1; i++) {
                    ctx.beginPath();
                    ctx.moveTo(cx + i * 4 - 1.8, mouthY - 2.6);
                    ctx.lineTo(cx + i * 4, mouthY + 1.6);
                    ctx.lineTo(cx + i * 4 + 1.8, mouthY - 2.6);
                    ctx.closePath();
                    ctx.fill();
                }
            }
        }

        ctx.restore();
    }
}

// ============================================================
// 陷阱基类
// ============================================================
class Trap extends Entity {
    constructor(x, y, width, height, options = {}) {
        super(x, y, width, height);
        this.type = 'trap';
        this.trapType = options.trapType || 'generic';
        this.triggered = false;
        this.triggerArea = options.triggerArea || null; // 自定义触发区域
        this.deathReason = options.deathReason || '被陷阱坑了';
        this.hintText = options.hintText || '这里有陷阱！';
        this.hintLevel = 1;
        this.active = true;
        this.visible = options.visible !== false;
        this.oneShot = options.oneShot !== false; // 触发一次后失效
    }

    checkTrigger(player, game) {
        if (!this.active || player.isDead) return false;
        const area = this.triggerArea || this;
        return Utils.rectCollision(player, area);
    }

    trigger(player, game) {
        if (this.triggered && this.oneShot) return;
        this.triggered = true;
        this.onTrigger(player, game);
    }

    onTrigger(player, game) {}
    update(dt, game) {}
    render(ctx, camera) {}
}

// ============================================================
// 隐形方块 - 跳跃时撞头，把玩家砸下去
// ============================================================
class InvisibleBlockTrap extends Trap {
    constructor(x, y, options = {}) {
        super(x, y, options.width || 40, options.height || 40, {
            trapType: CONFIG.TRAP_TYPES.INVISIBLE_BLOCK,
            deathReason: '撞到了隐形方块',
            hintText: '跳跃路径上方有看不见的方块！',
            ...options
        });
        this.showBlock = false;
        this.bounceTimer = 0;
    }

    update(dt, game) {
        if (this.bounceTimer > 0) this.bounceTimer -= dt;
    }

    checkTrigger(player, game) {
        if (!this.active || player.isDead) return false;
        // 玩家向上移动且头顶碰到方块
        return player.vy < 0 && Utils.rectCollision(player, this);
    }

    onTrigger(player, game) {
        this.showBlock = true;
        this.bounceTimer = 0.3;
        player.vy = 2; // 把玩家往下弹
        player.y = this.y + this.height + 1;
        AudioManager.playTrap();
        // 不一定直接死，可能只是把玩家弹进坑里
        // 如果下方是坑，玩家会掉下去死
    }

    render(ctx, camera) {
        if (!this.showBlock && !this.active) return;
        const screenX = this.x - camera.x;
        const screenY = this.y - camera.y;

        if (this.showBlock) {
            const bounce = this.bounceTimer > 0 ? Math.sin(this.bounceTimer * 20) * 3 : 0;
            // 显示为"?"方块被顶过的样子
            ctx.fillStyle = CONFIG.COLORS.usedBlock;
            ctx.fillRect(screenX, screenY + bounce, this.width, this.height);
            ctx.strokeStyle = '#000';
            ctx.lineWidth = 2;
            ctx.strokeRect(screenX, screenY + bounce, this.width, this.height);
        }
        // 未触发时完全不渲染（真正的隐形）
    }
}

// ============================================================
// 塌陷地板 - 踩上去后延迟塌陷
// ============================================================
class CollapseFloorTrap extends Trap {
    constructor(x, y, options = {}) {
        super(x, y, options.width || 40, options.height || 40, {
            trapType: CONFIG.TRAP_TYPES.COLLAPSE_FLOOR,
            deathReason: '地板塌了',
            hintText: '有些地板踩上去会塌！',
            visible: true,
            ...options
        });
        this.collapseTimer = 0;
        this.collapsing = false;
        this.collapsed = false;
        this.fallSpeed = 0;
        this.shakeOffset = 0;
        this.delay = options.delay || 0.5; // 踩上去后多久塌陷
    }

    update(dt, game) {
        if (this.collapsing && !this.collapsed) {
            this.collapseTimer += dt;
            this.shakeOffset = Math.sin(this.collapseTimer * 30) * 2;
            if (this.collapseTimer >= this.delay) {
                this.collapsed = true;
                this.active = false;
                // 从solidBlocks中移除
                const idx = game.level.solidBlocks.indexOf(this);
                if (idx > -1) game.level.solidBlocks.splice(idx, 1);
            }
        }
        if (this.collapsed) {
            this.fallSpeed += CONFIG.GRAVITY;
            this.y += this.fallSpeed;
            if (this.y > game.level.height + 200) this.active = false;
        }
    }

    checkTrigger(player, game) {
        if (!this.active || player.isDead || this.collapsing) return false;
        // 玩家站在上面
        return player.onGround &&
               player.bottom <= this.top + 5 &&
               player.right > this.left &&
               player.left < this.right;
    }

    onTrigger(player, game) {
        this.collapsing = true;
        this.collapseTimer = 0;
        AudioManager.playTrap();
    }

    render(ctx, camera) {
        const screenX = this.x - camera.x + this.shakeOffset;
        const screenY = this.y - camera.y;

        // 看起来像普通地面，但有细微裂纹
        ctx.fillStyle = this.collapsing ? '#a0522d' : CONFIG.COLORS.ground;
        ctx.fillRect(screenX, screenY, this.width, this.height);
        // 顶部草皮
        ctx.fillStyle = this.collapsing ? '#6b8e23' : CONFIG.COLORS.groundTop;
        ctx.fillRect(screenX, screenY, this.width, 6);

        // 裂纹（塌陷时更明显）
        if (this.collapsing || this.triggered) {
            ctx.strokeStyle = '#000';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(screenX + 5, screenY + 8);
            ctx.lineTo(screenX + 15, screenY + 20);
            ctx.lineTo(screenX + 10, screenY + 30);
            ctx.moveTo(screenX + 25, screenY + 5);
            ctx.lineTo(screenX + 30, screenY + 18);
            ctx.lineTo(screenX + 35, screenY + 28);
            ctx.stroke();
        }
    }
}

// ============================================================
// 尖刺方块 - 顶方块时弹出尖刺
// ============================================================
class SpikeBlockTrap extends Trap {
    constructor(x, y, options = {}) {
        super(x, y, options.width || 40, options.height || 40, {
            trapType: CONFIG.TRAP_TYPES.SPIKE_BLOCK,
            deathReason: '被尖刺扎到了',
            hintText: '有些方块顶开会弹出尖刺！',
            visible: true,
            ...options
        });
        this.spikesOut = false;
        this.spikeProgress = 0;
        this.bounceTimer = 0;
    }

    update(dt, game) {
        if (this.spikesOut) {
            this.spikeProgress = Math.min(1, this.spikeProgress + dt * 5);
        }
        if (this.bounceTimer > 0) this.bounceTimer -= dt;
    }

    checkTrigger(player, game) {
        if (!this.active || player.isDead) return false;
        // 玩家从下方顶方块
        return player.vy < 0 &&
               Math.abs(player.top - this.bottom) < 8 &&
               player.right > this.left + 4 &&
               player.left < this.right - 4;
    }

    onTrigger(player, game) {
        this.spikesOut = true;
        this.bounceTimer = 0.2;
        AudioManager.playTrap();
        // 尖刺弹出后如果玩家还在附近就死
        setTimeout(() => {
            if (this.active && player && !player.isDead) {
                const spikeArea = { x: this.x, y: this.y - 30, width: this.width, height: 30 };
                if (Utils.rectCollision(player, spikeArea)) {
                    player.die(this.deathReason, game);
                }
            }
        }, 100);
    }

    render(ctx, camera) {
        const screenX = this.x - camera.x;
        const bounce = this.bounceTimer > 0 ? Math.sin(this.bounceTimer * 30) * 2 : 0;
        const screenY = this.y - camera.y + bounce;

        // 方块本体
        ctx.fillStyle = this.spikesOut ? CONFIG.COLORS.usedBlock : CONFIG.COLORS.questionBlock;
        ctx.fillRect(screenX, screenY, this.width, this.height);
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 2;
        ctx.strokeRect(screenX, screenY, this.width, this.height);

        // 问号
        if (!this.spikesOut) {
            ctx.fillStyle = '#fff';
            ctx.font = 'bold 24px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('?', screenX + this.width / 2, screenY + this.height / 2);
        }

        // 尖刺
        if (this.spikeProgress > 0) {
            const spikeHeight = 30 * this.spikeProgress;
            ctx.fillStyle = CONFIG.COLORS.spike;
            const spikeCount = 4;
            const spikeWidth = this.width / spikeCount;
            for (let i = 0; i < spikeCount; i++) {
                ctx.beginPath();
                ctx.moveTo(screenX + i * spikeWidth, screenY);
                ctx.lineTo(screenX + i * spikeWidth + spikeWidth / 2, screenY - spikeHeight);
                ctx.lineTo(screenX + (i + 1) * spikeWidth, screenY);
                ctx.fill();
            }
            // 尖刺高光
            ctx.fillStyle = '#fff';
            for (let i = 0; i < spikeCount; i++) {
                ctx.fillRect(screenX + i * spikeWidth + spikeWidth / 2 - 1, screenY - spikeHeight + 2, 2, spikeHeight * 0.6);
            }
        }
    }
}

// ============================================================
// 假终点 - 到达旗杆后旗杆倒下，倒下后碰到才死（玩家可逃跑）
// ============================================================
class FakeGoalTrap extends Trap {
    constructor(x, y, options = {}) {
        super(x, y, options.width || 20, options.height || 160, {
            trapType: CONFIG.TRAP_TYPES.FAKE_GOAL,
            deathReason: '被倒下的旗杆砸到了！',
            hintText: '第一个终点可能是假的，旗杆会倒下来！',
            visible: true,
            oneShot: false,
            ...options
        });
        this.flagDown = false;       // 旗杆是否开始倒下
        this.fallProgress = 0;       // 倒下进度 0-1
        this.fallen = false;          // 是否完全倒下
        this.deathTriggered = false;
        this.baseX = this.x + this.width / 2;  // 旗杆底部X
        this.baseY = this.y + this.height;     // 旗杆底部Y
        this.poleLength = this.height;          // 旗杆长度
    }

    update(dt, game) {
        // 倒下动画
        if (this.flagDown && this.fallProgress < 1) {
            this.fallProgress = Math.min(1, this.fallProgress + dt * 1.8);
            if (this.fallProgress >= 1) {
                this.fallen = true;
                // 倒下时屏幕震动（短促）
                if (typeof Renderer !== 'undefined') {
                    Renderer.shake(4, 0.72);
                }
                AudioManager.playTrap();
            }
        }

        // 倒下过程中，旗杆扫到玩家才死（完全倒在地上后不造成伤害）
        // 倒下开始后0.15秒才检测碰撞，给玩家反应时间
        if (this.flagDown && !this.fallen && this.fallProgress > 0.15 &&
            game && game.player && !game.player.isDead && !game.player.invincible) {
            const angle = this.fallProgress * Math.PI / 2;
            // 只检测旗杆中上部的点（底部是旋转中心，不造成伤害）
            const ratios = [0.4, 0.6, 0.8, 1.0];
            for (const t of ratios) {
                const px = this.baseX + Math.sin(angle) * this.poleLength * t;
                const py = this.baseY - Math.cos(angle) * this.poleLength * t;
                const pointBox = { x: px - 10, y: py - 10, width: 20, height: 20 };
                if (Utils.rectCollision(game.player, pointBox)) {
                    game.player.die('被倒下的旗杆砸到了！', game);
                    break;
                }
            }
        }
    }

    checkTrigger(player, game) {
        if (!this.active || player.isDead || this.deathTriggered) return false;
        // 玩家碰到旗杆本体（站立状态）
        return Utils.rectCollision(player, this);
    }

    onTrigger(player, game) {
        if (this.deathTriggered) return;
        this.deathTriggered = true;
        this.flagDown = true;
        // 警告音效
        AudioManager.playTrap();
        // 不再直接杀死玩家，玩家有时间逃跑
    }

    render(ctx, camera) {
        const screenX = this.x - camera.x;
        const screenY = this.y - camera.y;
        const baseScreenX = screenX + this.width / 2;
        const baseScreenY = screenY + this.height;

        // 底座（始终在底部）
        ctx.fillStyle = '#555';
        ctx.fillRect(screenX - 5, baseScreenY - 10, this.width + 10, 10);

        if (!this.flagDown) {
            // 站立状态：正常旗杆
            ctx.fillStyle = CONFIG.COLORS.flagPole;
            ctx.fillRect(baseScreenX - 3, screenY, 6, this.height);

            // 顶部球
            ctx.fillStyle = '#FFD700';
            ctx.beginPath();
            ctx.arc(baseScreenX, screenY, 6, 0, Math.PI * 2);
            ctx.fill();

            // 旗子（绿色，伪装成真终点）
            ctx.fillStyle = CONFIG.COLORS.goal;
            ctx.beginPath();
            ctx.moveTo(baseScreenX, screenY + 10);
            ctx.lineTo(baseScreenX + 30, screenY + 18);
            ctx.lineTo(baseScreenX, screenY + 30);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#000';
            ctx.lineWidth = 1;
            ctx.stroke();
        } else {
            // 倒下状态：旗杆绕底部向右旋转倒下
            const fallAngle = this.fallProgress * Math.PI / 2; // 0到90度
            const poleLen = this.poleLength;

            ctx.save();
            ctx.translate(baseScreenX, baseScreenY);
            ctx.rotate(fallAngle);

            // 旗杆（从底部向上绘制，旋转后变成向右倒）
            ctx.fillStyle = CONFIG.COLORS.flagPole;
            ctx.fillRect(-3, -poleLen, 6, poleLen);

            // 顶部球（在旗杆末端）
            ctx.fillStyle = '#FFD700';
            ctx.beginPath();
            ctx.arc(0, -poleLen, 6, 0, Math.PI * 2);
            ctx.fill();

            // 旗子（倒下后变成红色，暴露是假的）
            ctx.fillStyle = this.fallen ? '#ff0000' : '#ff6600';
            ctx.beginPath();
            ctx.moveTo(0, -poleLen + 10);
            ctx.lineTo(30, -poleLen + 18);
            ctx.lineTo(0, -poleLen + 30);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#000';
            ctx.lineWidth = 1;
            ctx.stroke();

            ctx.restore();

            // 完全倒下后，在地上画一个阴影/砸痕
            if (this.fallen) {
                ctx.fillStyle = 'rgba(0,0,0,0.2)';
                ctx.beginPath();
                ctx.ellipse(baseScreenX + poleLen * 0.4, baseScreenY + 2, poleLen * 0.4, 4, 0, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }
}

// ============================================================
// 致命装饰 - 背景元素（云、花等）突然攻击
// ============================================================
class DeadlyDecorationTrap extends Trap {
    constructor(x, y, options = {}) {
        super(x, y, options.width || 60, options.height || 40, {
            trapType: CONFIG.TRAP_TYPES.DEADLY_DECORATION,
            deathReason: '被背景元素攻击了',
            hintText: '小心背景里的东西，它们可能会动！',
            visible: true,
            ...options
        });
        this.decoType = options.decoType || 'cloud'; // cloud, flower, sun
        this.attacking = false;
        this.attackProgress = 0;
        this.originalY = y;
        this.projectiles = [];
    }

    update(dt, game) {
        if (this.attacking) {
            this.attackProgress += dt;
            if (this.decoType === 'cloud') {
                // 云往下砸
                this.y = this.originalY + Math.min(300, this.attackProgress * 400);
            }
        }

        // 更新投射物
        for (const p of this.projectiles) {
            p.x += p.vx;
            p.y += p.vy;
            p.vy += 0.2;
            if (game.player && !game.player.isDead && Utils.rectCollision(p, game.player)) {
                game.player.die(this.deathReason, game);
            }
        }
        this.projectiles = this.projectiles.filter(p => p.y < game.level.height + 100);
    }

    checkTrigger(player, game) {
        if (!this.active || player.isDead || this.attacking) return false;
        // 玩家靠近时触发
        return Math.abs(player.centerX - this.centerX) < 120 &&
               Math.abs(player.centerY - this.centerY) < 200;
    }

    onTrigger(player, game) {
        this.attacking = true;
        this.attackProgress = 0;
        AudioManager.playTrap();

        if (this.decoType === 'flower') {
            // 花发射火球
            for (let i = 0; i < 3; i++) {
                setTimeout(() => {
                    if (this.active) {
                        this.projectiles.push({
                            x: this.centerX - 5,
                            y: this.centerY,
                            width: 10,
                            height: 10,
                            vx: (player.centerX - this.centerX) * 0.02,
                            vy: -3
                        });
                    }
                }, i * 300);
            }
        }
    }

    render(ctx, camera) {
        const screenX = this.x - camera.x;
        const screenY = this.y - camera.y;

        if (this.decoType === 'cloud') {
            // 愤怒的云
            ctx.fillStyle = this.attacking ? '#666' : CONFIG.COLORS.cloud;
            ctx.beginPath();
            ctx.arc(screenX + 15, screenY + 20, 15, 0, Math.PI * 2);
            ctx.arc(screenX + 35, screenY + 15, 18, 0, Math.PI * 2);
            ctx.arc(screenX + 55, screenY + 20, 15, 0, Math.PI * 2);
            ctx.fill();
            // 眼睛
            if (this.attacking) {
                ctx.fillStyle = '#ff0000';
                ctx.fillRect(screenX + 25, screenY + 12, 5, 5);
                ctx.fillRect(screenX + 40, screenY + 12, 5, 5);
            }
        } else if (this.decoType === 'flower') {
            // 食人花
            ctx.fillStyle = '#228B22';
            ctx.fillRect(screenX + this.width / 2 - 4, screenY + 20, 8, this.height - 20);
            // 花头
            ctx.fillStyle = this.attacking ? '#ff0000' : '#ff69b4';
            ctx.beginPath();
            ctx.arc(screenX + this.width / 2, screenY + 15, 18, 0, Math.PI * 2);
            ctx.fill();
            // 嘴
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(screenX + this.width / 2, screenY + 18, 8, 0, Math.PI);
            ctx.fill();
        }

        // 投射物
        for (const p of this.projectiles) {
            ctx.fillStyle = '#ff4500';
            ctx.beginPath();
            ctx.arc(p.x - camera.x + p.width / 2, p.y - camera.y + p.height / 2, p.width / 2, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffd700';
            ctx.beginPath();
            ctx.arc(p.x - camera.x + p.width / 2, p.y - camera.y + p.height / 2, p.width / 4, 0, Math.PI * 2);
            ctx.fill();
        }
    }
}

// ============================================================
// 负向道具 - 看起来是增益，吃了反而出事
// ============================================================
class NegativeItemTrap extends Trap {
    constructor(x, y, options = {}) {
        super(x, y, options.width || 28, options.height || 28, {
            trapType: CONFIG.TRAP_TYPES.NEGATIVE_ITEM,
            deathReason: '被奇怪的道具坑了',
            hintText: '不是所有道具都是好的！',
            visible: true,
            ...options
        });
        this.effect = options.effect || 'reverse'; // slow, fast, reverse, gravity_flip, death
        this.effectDuration = options.effectDuration || 5;
        this.collected = false;
        this.bobOffset = 0;
        this.bobTimer = Math.random() * Math.PI * 2;
    }

    update(dt, game) {
        this.bobTimer += dt * 3;
        this.bobOffset = Math.sin(this.bobTimer) * 3;
    }

    checkTrigger(player, game) {
        if (!this.active || player.isDead || this.collected) return false;
        return Utils.rectCollision(player, this);
    }

    onTrigger(player, game) {
        this.collected = true;
        this.active = false;

        if (this.effect === 'death') {
            player.die(this.deathReason, game);
        } else {
            player.applyNegativeEffect(this.effect, this.effectDuration);
        }
        AudioManager.playCoin();
    }

    render(ctx, camera) {
        if (this.collected) return;
        const screenX = this.x - camera.x;
        const screenY = this.y - camera.y + this.bobOffset;

        // 看起来像普通蘑菇/道具（糖果配色，death 用暗紫毒蘑菇而非纯黑）
        const colors = {
            slow: '#4DABF7',
            fast: '#FD7E14',
            reverse: '#E64980',
            gravity_flip: '#22D3EE',
            death: '#862E9C'
        };
        const cap = colors[this.effect] || '#FD7E14';
        const cx = screenX + this.width / 2;

        // 蘑菇柄（米白、圆润）
        ctx.fillStyle = '#FFF4E6';
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(screenX + 6, screenY + 10, this.width - 12, this.height - 11, 4)
                      : ctx.rect(screenX + 6, screenY + 10, this.width - 12, this.height - 11);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.12)';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // 蘑菇帽（饱满半圆 + 平底）
        ctx.fillStyle = cap;
        ctx.beginPath();
        ctx.arc(cx, screenY + 11, 13, Math.PI, 0);
        ctx.lineTo(cx + 13, screenY + 12);
        ctx.lineTo(cx - 13, screenY + 12);
        ctx.closePath();
        ctx.fill();
        // 帽顶高光
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath();
        ctx.ellipse(cx - 4, screenY + 4, 3.4, 2.2, -0.5, 0, Math.PI * 2);
        ctx.fill();
        // 帽上圆点
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.arc(screenX + 8, screenY + 7, 2.4, 0, Math.PI * 2);
        ctx.arc(screenX + this.width - 8, screenY + 9, 2.4, 0, Math.PI * 2);
        ctx.fill();

        // 闪烁的邪恶小眼睛
        if (Math.floor(performance.now() / 220) % 2 === 0) {
            ctx.fillStyle = '#B00020';
            ctx.beginPath();
            ctx.arc(screenX + 10, screenY + 16, 1.7, 0, Math.PI * 2);
            ctx.arc(screenX + this.width - 10, screenY + 16, 1.7, 0, Math.PI * 2);
            ctx.fill();
        }
    }
}

// ============================================================
// 静态尖刺 - 铺在地面/平台上的尖刺，碰到就死
// ============================================================
class StaticSpike extends Trap {
    constructor(x, y, options = {}) {
        const spikeCount = options.spikeCount || 3;
        const spikeWidth = options.spikeWidth || 16;
        const width = spikeCount * spikeWidth;
        const height = options.height || 24;
        super(x, y, width, height, {
            trapType: CONFIG.TRAP_TYPES.STATIC_SPIKE,
            deathReason: options.deathReason || '被尖刺扎到了！',
            hintText: options.hintText || '地上有尖刺，不要碰！',
            visible: true,
            oneShot: false,
            ...options
        });
        this.spikeCount = spikeCount;
        this.spikeWidth = spikeWidth;
        this.spikeHeight = height;
        // 实际碰撞区域比视觉小一点（尖刺三角形），更公平
        this.hitbox = {
            x: x + 2,
            y: y + height * 0.4,
            width: width - 4,
            height: height * 0.6
        };
    }

    update(dt, game) {
        // 静态尖刺不需要更新
    }

    checkTrigger(player, game) {
        if (!this.active || player.isDead || player.invincible) return false;
        return Utils.rectCollision(player, this.hitbox);
    }

    onTrigger(player, game) {
        player.die(this.deathReason, game);
    }

    render(ctx, camera) {
        const screenX = this.x - camera.x;
        const screenY = this.y - camera.y;

        // 底座
        ctx.fillStyle = '#555';
        ctx.fillRect(screenX, screenY + this.spikeHeight - 4, this.width, 4);

        // 绘制每个尖刺（三角形）
        for (let i = 0; i < this.spikeCount; i++) {
            const sx = screenX + i * this.spikeWidth;
            // 尖刺主体
            ctx.fillStyle = CONFIG.COLORS.spike;
            ctx.beginPath();
            ctx.moveTo(sx, screenY + this.spikeHeight);
            ctx.lineTo(sx + this.spikeWidth / 2, screenY);
            ctx.lineTo(sx + this.spikeWidth, screenY + this.spikeHeight);
            ctx.closePath();
            ctx.fill();
            // 尖刺阴影（右侧暗面）
            ctx.fillStyle = CONFIG.COLORS.spikeDark;
            ctx.beginPath();
            ctx.moveTo(sx + this.spikeWidth / 2, screenY);
            ctx.lineTo(sx + this.spikeWidth, screenY + this.spikeHeight);
            ctx.lineTo(sx + this.spikeWidth / 2, screenY + this.spikeHeight);
            ctx.closePath();
            ctx.fill();
            // 高光
            ctx.fillStyle = 'rgba(255,255,255,0.4)';
            ctx.beginPath();
            ctx.moveTo(sx + this.spikeWidth / 2, screenY + 2);
            ctx.lineTo(sx + this.spikeWidth / 2 - 2, screenY + this.spikeHeight * 0.5);
            ctx.lineTo(sx + this.spikeWidth / 2, screenY + this.spikeHeight * 0.5);
            ctx.closePath();
            ctx.fill();
        }
    }
}

// ============================================================
// 伸缩尖刺 - 靠近时从地面突然弹出（I Wanna 式初见杀：可勾引、可记忆）
// ============================================================
class SpikeRiseTrap extends Trap {
    constructor(x, y, options = {}) {
        const spikeCount = options.spikeCount || 3;
        const spikeWidth = options.spikeWidth || 16;
        const width = spikeCount * spikeWidth;
        const height = options.height || 28;
        super(x, y, width, height, {
            trapType: CONFIG.TRAP_TYPES.SPIKE_RISE || 'spike_rise',
            deathReason: options.deathReason || '地上突然冒出尖刺！',
            hintText: options.hintText || '地面有机关，靠近会弹刺，先勾引它弹出再通过！',
            visible: true,
            oneShot: false,
            ...options
        });
        this.spikeCount = spikeCount;
        this.spikeWidth = spikeWidth;
        this.spikeHeight = height;
        this.groundY = y + height;
        this.triggerRange = options.triggerRange || 95;
        this.warnTime = options.warnTime != null ? options.warnTime : 0.28;
        this.riseTime = options.riseTime || 0.12;
        this.holdTime = options.holdTime != null ? options.holdTime : 1.6;
        this.downTime = options.downTime || 0.22;
        this.state = 'hidden';   // hidden -> warn -> up -> down -> hidden
        this.rising = false;     // up 状态内：是否处于伸出动画阶段
        this.timer = 0;
        this.progress = 0;       // 伸出进度 0~1
    }

    _easeOutBack(t) {
        const c1 = 1.70158, c3 = c1 + 1;
        return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }

    update(dt, game) {
        const player = game.player;
        const nearX = player && !player.isDead &&
            Math.abs(player.centerX - (this.x + this.width / 2)) < this.triggerRange;
        const sameLevel = player && Math.abs(player.bottom - this.groundY) < 52;

        switch (this.state) {
            case 'hidden':
                this.progress = 0;
                if (nearX && sameLevel) { this.state = 'warn'; this.timer = this.warnTime; }
                break;
            case 'warn':
                this.timer -= dt;
                if (this.timer <= 0) {
                    this.state = 'up';
                    this.rising = true;
                    this.timer = this.riseTime;
                    AudioManager.playTrap();
                }
                break;
            case 'up':
                if (this.rising) {
                    this.timer -= dt;
                    this.progress = this._easeOutBack(Utils.clamp(1 - this.timer / this.riseTime, 0, 1));
                    if (this.timer <= 0) { this.rising = false; this.progress = 1; this.timer = this.holdTime; }
                } else {
                    this.timer -= dt;
                    if (this.timer <= 0) { this.state = 'down'; this.timer = this.downTime; }
                }
                break;
            case 'down':
                this.timer -= dt;
                this.progress = Utils.clamp(this.timer / this.downTime, 0, 1);
                if (this.timer <= 0) { this.state = 'hidden'; this.progress = 0; }
                break;
        }
    }

    checkTrigger(player, game) {
        if (!this.active || player.isDead || player.invincible) return false;
        if (this.state !== 'up' || this.progress < 0.55) return false;
        const curH = this.spikeHeight * this.progress;
        const hb = {
            x: this.x + 3,
            y: this.groundY - curH,
            width: this.width - 6,
            height: curH * 0.72
        };
        return Utils.rectCollision(player, hb);
    }

    onTrigger(player, game) {
        player.die(this.deathReason, game);
    }

    render(ctx, camera) {
        const sx = this.x - camera.x;
        const groundScreenY = this.groundY - camera.y;
        ctx.save();

        if (this.state === 'hidden') {
            // 细微裂缝（仔细看能发现的彩蛋提示）
            ctx.strokeStyle = 'rgba(0,0,0,0.22)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(sx + 2, groundScreenY);
            for (let i = 0; i <= this.width - 4; i += 8) {
                ctx.lineTo(sx + 2 + i, groundScreenY + ((i / 8) % 2 ? -1.5 : 0));
            }
            ctx.stroke();
        } else if (this.state === 'warn') {
            const shake = Math.sin(performance.now() / 30) * 1.2;
            ctx.strokeStyle = 'rgba(60,20,20,0.6)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(sx + 2, groundScreenY);
            ctx.lineTo(sx + this.width - 2, groundScreenY);
            ctx.stroke();
            if (Math.floor(performance.now() / 120) % 2 === 0) {
                ctx.fillStyle = '#FF3B30';
                ctx.font = 'bold 20px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText('!', sx + this.width / 2 + shake, groundScreenY - 12);
            }
        } else {
            const curH = Math.max(2, this.spikeHeight * this.progress);
            for (let i = 0; i < this.spikeCount; i++) {
                const bx = sx + i * this.spikeWidth;
                const top = groundScreenY - curH;
                ctx.fillStyle = '#D7DCE6';
                ctx.beginPath();
                ctx.moveTo(bx, groundScreenY);
                ctx.lineTo(bx + this.spikeWidth / 2, top);
                ctx.lineTo(bx + this.spikeWidth, groundScreenY);
                ctx.closePath(); ctx.fill();
                ctx.fillStyle = '#9AA3B2';
                ctx.beginPath();
                ctx.moveTo(bx + this.spikeWidth / 2, top);
                ctx.lineTo(bx + this.spikeWidth, groundScreenY);
                ctx.lineTo(bx + this.spikeWidth / 2, groundScreenY);
                ctx.closePath(); ctx.fill();
                ctx.fillStyle = 'rgba(255,255,255,0.55)';
                ctx.beginPath();
                ctx.moveTo(bx + this.spikeWidth / 2, top + 2);
                ctx.lineTo(bx + this.spikeWidth / 2 - 2, groundScreenY - curH * 0.4);
                ctx.lineTo(bx + this.spikeWidth / 2, groundScreenY - curH * 0.4);
                ctx.closePath(); ctx.fill();
            }
            ctx.fillStyle = '#6B7280';
            ctx.fillRect(sx, groundScreenY - 2, this.width, 3);
        }
        ctx.restore();
    }
}

// ============================================================
// 金币（收集品，非陷阱）
// ============================================================
class Coin extends Entity {
    constructor(x, y) {
        super(x, y, 20, 24);
        this.type = 'coin';
        this.collected = false;
        this.bobTimer = Math.random() * Math.PI * 2;
        this.animFrame = 0;
        this.animTimer = 0;
    }

    update(dt, game) {
        this.bobTimer += dt * 3;
        this.animTimer += dt;
        if (this.animTimer > 0.1) {
            this.animTimer = 0;
            this.animFrame = (this.animFrame + 1) % 4;
        }

        if (!this.collected && game.player && !game.player.isDead) {
            if (Utils.rectCollision(this, game.player)) {
                this.collected = true;
                this.active = false;
                game.player.coins++;
                AudioManager.playCoin();
            }
        }
    }

    render(ctx, camera) {
        if (this.collected) return;
        const screenX = this.x - camera.x;
        const screenY = this.y - camera.y + Math.sin(this.bobTimer) * 3;

        // 用连续时间驱动平滑旋转，最小宽度0.2避免完全消失闪烁
        const scaleX = 0.2 + 0.8 * Math.abs(Math.cos(this.bobTimer * 2.5));
        ctx.save();
        ctx.translate(screenX + this.width / 2, screenY + this.height / 2);
        ctx.scale(scaleX, 1);

        ctx.fillStyle = CONFIG.COLORS.coin;
        ctx.beginPath();
        ctx.ellipse(0, 0, this.width / 2, this.height / 2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = CONFIG.COLORS.coinDark;
        ctx.beginPath();
        ctx.ellipse(0, 0, this.width / 3, this.height / 3, 0, 0, Math.PI * 2);
        ctx.fill();
        // 高光
        if (scaleX > 0.5) {
            ctx.fillStyle = 'rgba(255,255,255,0.5)';
            ctx.beginPath();
            ctx.ellipse(-this.width / 6, -this.height / 6, this.width / 8, this.height / 6, 0, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }
}

// ============================================================
// 可推箱子 - 玩家可水平推动、可站上去垫高，解谜核心物件
// ============================================================
class PushBox extends Entity {
    constructor(x, y, options = {}) {
        super(x, y, options.width || 40, options.height || 40);
        this.type = 'pushbox';
        this.vy = 0;
        this.onGround = false;
        this.pushAnim = 0;
    }

    // 尝试水平移动 dx；撞地形/其他箱子则原地不动，返回是否移动成功
    tryMoveX(dx, level) {
        if (!dx) return true;
        const nx = Utils.clamp(this.x + dx, 0, level.width - this.width);
        if (Math.abs(nx - this.x) < 0.001) return false;
        const probe = { x: nx, y: this.y, width: this.width, height: this.height };
        for (const b of level.solidBlocks) {
            if (Utils.rectCollision(probe, b)) return false;
        }
        for (const o of level.boxes) {
            if (o === this || !o.active) continue;
            if (Utils.rectCollision(probe, o)) return false;
        }
        this.x = nx;
        this.pushAnim = 1;
        return true;
    }

    update(dt, game) {
        const level = game.level;
        this.vy += CONFIG.GRAVITY;
        if (this.vy > CONFIG.MAX_FALL_SPEED) this.vy = CONFIG.MAX_FALL_SPEED;
        this.y += this.vy;
        this.onGround = false;
        const landOn = (b) => { this.y = b.y - this.height; this.vy = 0; this.onGround = true; };
        for (const b of level.solidBlocks) {
            if (Utils.rectCollision(this, b) && this.vy >= 0 && this.bottom - this.vy <= b.y + 6) {
                landOn(b);
            }
        }
        for (const o of level.boxes) {
            if (o === this || !o.active) continue;
            if (Utils.rectCollision(this, o) && this.vy >= 0 && this.bottom - this.vy <= o.y + 6) {
                landOn(o);
            }
        }
        // 掉出地图（被推下坑）
        if (this.y > level.height + 120) this.active = false;
        this.pushAnim = Utils.lerp(this.pushAnim, 0, 0.18);
    }

    render(ctx, camera) {
        const sx = this.x - camera.x;
        const sy = this.y - camera.y;
        ctx.save();
        ctx.translate(sx + this.width / 2, sy + this.height / 2);
        ctx.rotate(Math.sin(performance.now() / 120) * 0.03 * this.pushAnim);
        const w = this.width, h = this.height;

        // 主体（蜂蜜木箱，垂直渐变）
        const grad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
        grad.addColorStop(0, '#EBB97C');
        grad.addColorStop(1, '#D09553');
        ctx.fillStyle = grad;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(-w / 2, -h / 2, w, h, 7); else ctx.rect(-w / 2, -h / 2, w, h);
        ctx.fill();
        ctx.strokeStyle = '#A9702F';
        ctx.lineWidth = 2;
        ctx.stroke();

        // 十字加固木条
        ctx.strokeStyle = '#BC8542';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 4, 0); ctx.lineTo(w / 2 - 4, 0);
        ctx.moveTo(0, -h / 2 + 4); ctx.lineTo(0, h / 2 - 4);
        ctx.stroke();

        // 顶部高光
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(-w / 2 + 5, -h / 2 + 4, w - 10, 6, 3); else ctx.rect(-w / 2 + 5, -h / 2 + 4, w - 10, 6);
        ctx.fill();

        // 四角铆钉
        ctx.fillStyle = '#8A5A26';
        const corners = [[-w / 2 + 6, -h / 2 + 6], [w / 2 - 6, -h / 2 + 6], [-w / 2 + 6, h / 2 - 6], [w / 2 - 6, h / 2 - 6]];
        for (const c of corners) {
            ctx.beginPath(); ctx.arc(c[0], c[1], 1.8, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
    }
}

// ============================================================
// 弹簧（正常机制）
// ============================================================
class Spring extends Entity {
    constructor(x, y, options = {}) {
        super(x, y, options.width || 36, options.height || 20);
        this.type = 'spring';
        this.compressed = false;
        this.compressTimer = 0;
        this.bounceForce = options.bounceForce || -18;
    }

    update(dt, game) {
        if (this.compressed) {
            this.compressTimer += dt;
            if (this.compressTimer > 0.15) {
                this.compressed = false;
            }
        }

        if (game.player && !game.player.isDead && game.player.vy >= 0) {
            if (Utils.rectCollision(game.player, this) &&
                game.player.bottom - game.player.vy <= this.top + 5) {
                game.player.y = this.y - game.player.height;
                game.player.vy = this.bounceForce;
                game.player.jumpCount = 0;
                this.compressed = true;
                this.compressTimer = 0;
                AudioManager.playSpring();
            }
        }
    }

    render(ctx, camera) {
        const screenX = this.x - camera.x;
        const screenY = this.y - camera.y;
        const compress = this.compressed ? 8 : 0;

        // 底座
        ctx.fillStyle = '#888';
        ctx.fillRect(screenX, screenY + this.height - 6, this.width, 6);
        // 弹簧
        ctx.fillStyle = CONFIG.COLORS.spring;
        ctx.fillRect(screenX + 4, screenY + compress, this.width - 8, this.height - 6 - compress);
        // 顶部
        ctx.fillStyle = '#ff1493';
        ctx.fillRect(screenX + 2, screenY + compress - 4, this.width - 4, 6);
        // 弹簧线条
        ctx.strokeStyle = '#c71585';
        ctx.lineWidth = 1;
        for (let i = 0; i < 3; i++) {
            const ly = screenY + compress + 4 + i * 4;
            ctx.beginPath();
            ctx.moveTo(screenX + 6, ly);
            ctx.lineTo(screenX + this.width - 6, ly + 2);
            ctx.stroke();
        }
    }
}

// ============================================================
// 移动平台（正常机制）
// ============================================================
class MovingPlatform extends Entity {
    constructor(x, y, options = {}) {
        super(x, y, options.width || 80, options.height || 16);
        this.type = 'moving_platform';
        this.startX = x;
        this.startY = y;
        this.moveX = options.moveX || 0;
        this.moveY = options.moveY || 0;
        this.speed = options.speed || 1;
        this.progress = 0;
        this.direction = 1;
        this.vx = 0;
        this.vy = 0;
    }

    update(dt, game) {
        this.progress += this.speed * this.direction * 0.01;
        if (this.progress >= 1) { this.progress = 1; this.direction = -1; }
        if (this.progress <= 0) { this.progress = 0; this.direction = 1; }

        const newX = this.startX + this.moveX * this.progress;
        const newY = this.startY + this.moveY * this.progress;
        this.vx = newX - this.x;
        this.vy = newY - this.y;
        this.x = newX;
        this.y = newY;
    }

    render(ctx, camera) {
        const screenX = this.x - camera.x;
        const screenY = this.y - camera.y;

        ctx.fillStyle = '#CD853F';
        ctx.fillRect(screenX, screenY, this.width, this.height);
        ctx.fillStyle = '#8B6914';
        ctx.fillRect(screenX, screenY + this.height - 4, this.width, 4);
        // 木纹
        ctx.strokeStyle = '#8B6914';
        ctx.lineWidth = 1;
        for (let i = 1; i < 4; i++) {
            ctx.beginPath();
            ctx.moveTo(screenX + i * (this.width / 4), screenY);
            ctx.lineTo(screenX + i * (this.width / 4), screenY + this.height);
            ctx.stroke();
        }
    }
}

// ============================================================
// 真终点
// ============================================================
class Goal extends Entity {
    constructor(x, y) {
        super(x, y, 20, 160);
        this.type = 'goal';
        this.reached = false;
        this.flagProgress = 0;
    }

    update(dt, game) {
        if (this.reached && this.flagProgress < 1) {
            this.flagProgress = Math.min(1, this.flagProgress + dt * 2);
        }

        if (!this.reached && game.player && !game.player.isDead) {
            if (Utils.rectCollision(game.player, this)) {
                this.reached = true;
                game.onLevelComplete();
            }
        }
    }

    render(ctx, camera) {
        const screenX = this.x - camera.x;
        const screenY = this.y - camera.y;

        // 旗杆
        ctx.fillStyle = CONFIG.COLORS.flagPole;
        ctx.fillRect(screenX + this.width / 2 - 3, screenY, 6, this.height);
        // 顶部球
        ctx.fillStyle = '#FFD700';
        ctx.beginPath();
        ctx.arc(screenX + this.width / 2, screenY, 6, 0, Math.PI * 2);
        ctx.fill();

        // 旗子（绿色，真终点）
        const flagY = screenY + 10 + this.flagProgress * (this.height - 40);
        ctx.fillStyle = CONFIG.COLORS.goal;
        ctx.beginPath();
        ctx.moveTo(screenX + this.width / 2, flagY);
        ctx.lineTo(screenX + this.width / 2 + 30, flagY + 8);
        ctx.lineTo(screenX + this.width / 2, flagY + 20);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1;
        ctx.stroke();

        // 底座
        ctx.fillStyle = '#555';
        ctx.fillRect(screenX - 5, screenY + this.height - 10, this.width + 10, 10);
    }
}
