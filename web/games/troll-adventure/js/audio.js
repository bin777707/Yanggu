// 音效系统 - 使用 Web Audio API 合成音效，无需外部音频文件
const AudioManager = {
    ctx: null,
    musicGain: null,
    sfxGain: null,
    musicOscillator: null,
    musicInterval: null,
    enabled: true,
    musicEnabled: true,

    // 初始化
    init() {
        try {
            this.ctx = new (window.AudioContext || window.webkitAudioContext)();
            this.musicGain = this.ctx.createGain();
            this.sfxGain = this.ctx.createGain();
            this.musicGain.connect(this.ctx.destination);
            this.sfxGain.connect(this.ctx.destination);
            this.musicGain.gain.value = CONFIG.MUSIC_VOLUME;
            this.sfxGain.gain.value = CONFIG.SOUND_VOLUME;
        } catch (e) {
            console.warn('Web Audio 不支持', e);
        }
    },

    // 恢复音频上下文（用户交互后调用）
    resume() {
        if (this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
    },

    // 设置音效开关
    setSoundEnabled(enabled) {
        this.enabled = enabled;
        if (this.sfxGain) {
            this.sfxGain.gain.value = enabled ? CONFIG.SOUND_VOLUME : 0;
        }
    },

    // 设置音乐开关
    setMusicEnabled(enabled) {
        this.musicEnabled = enabled;
        if (this.musicGain) {
            this.musicGain.gain.value = enabled ? CONFIG.MUSIC_VOLUME : 0;
        }
        if (!enabled) {
            this.stopMusic();
        }
    },

    // 播放简单音调
    playTone(frequency, duration, type = 'square', volume = 1) {
        if (!this.ctx || !this.enabled) return;
        try {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = type;
            osc.frequency.value = frequency;
            gain.gain.setValueAtTime(volume * 0.3, this.ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
            osc.connect(gain);
            gain.connect(this.sfxGain);
            osc.start();
            osc.stop(this.ctx.currentTime + duration);
        } catch (e) {}
    },

    // 跳跃音效
    playJump() {
        if (!this.ctx || !this.enabled) return;
        try {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'square';
            osc.frequency.setValueAtTime(300, this.ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(600, this.ctx.currentTime + 0.1);
            gain.gain.setValueAtTime(0.2, this.ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.15);
            osc.connect(gain);
            gain.connect(this.sfxGain);
            osc.start();
            osc.stop(this.ctx.currentTime + 0.15);
        } catch (e) {}
    },

    // 二段跳音效（更高音调，更短促）
    playDoubleJump() {
        if (!this.ctx || !this.enabled) return;
        try {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'square';
            osc.frequency.setValueAtTime(500, this.ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(900, this.ctx.currentTime + 0.08);
            gain.gain.setValueAtTime(0.18, this.ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.12);
            osc.connect(gain);
            gain.connect(this.sfxGain);
            osc.start();
            osc.stop(this.ctx.currentTime + 0.12);

            // 加一个轻微的"叮"声
            setTimeout(() => {
                if (!this.ctx || !this.enabled) return;
                const osc2 = this.ctx.createOscillator();
                const gain2 = this.ctx.createGain();
                osc2.type = 'sine';
                osc2.frequency.setValueAtTime(1200, this.ctx.currentTime);
                gain2.gain.setValueAtTime(0.1, this.ctx.currentTime);
                gain2.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.08);
                osc2.connect(gain2);
                gain2.connect(this.sfxGain);
                osc2.start();
                osc2.stop(this.ctx.currentTime + 0.08);
            }, 30);
        } catch (e) {}
    },

    // 死亡音效
    playDeath() {
        if (!this.ctx || !this.enabled) return;
        try {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(400, this.ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(80, this.ctx.currentTime + 0.5);
            gain.gain.setValueAtTime(0.3, this.ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.5);
            osc.connect(gain);
            gain.connect(this.sfxGain);
            osc.start();
            osc.stop(this.ctx.currentTime + 0.5);

            // 加一个下降的噪声
            setTimeout(() => this.playTone(150, 0.2, 'square', 0.5), 100);
        } catch (e) {}
    },

    // 通关音效
    playWin() {
        if (!this.ctx || !this.enabled) return;
        const notes = [523, 659, 784, 1047]; // C5 E5 G5 C6
        notes.forEach((freq, i) => {
            setTimeout(() => this.playTone(freq, 0.2, 'square', 0.8), i * 120);
        });
        setTimeout(() => this.playTone(1047, 0.4, 'square', 0.8), 500);
    },

    // 金币音效
    playCoin() {
        if (!this.ctx || !this.enabled) return;
        this.playTone(988, 0.08, 'square', 0.6);
        setTimeout(() => this.playTone(1319, 0.15, 'square', 0.6), 60);
    },

    // 陷阱触发音效
    playTrap() {
        if (!this.ctx || !this.enabled) return;
        try {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(200, this.ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(100, this.ctx.currentTime + 0.1);
            gain.gain.setValueAtTime(0.25, this.ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.15);
            osc.connect(gain);
            gain.connect(this.sfxGain);
            osc.start();
            osc.stop(this.ctx.currentTime + 0.15);
        } catch (e) {}
    },

    // 按钮点击音效
    playClick() {
        this.playTone(800, 0.05, 'square', 0.4);
    },

    // 提示音效
    playHint() {
        this.playTone(660, 0.1, 'sine', 0.6);
        setTimeout(() => this.playTone(880, 0.15, 'sine', 0.6), 100);
    },

    // 弹簧音效
    playSpring() {
        if (!this.ctx || !this.enabled) return;
        try {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(200, this.ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(800, this.ctx.currentTime + 0.15);
            gain.gain.setValueAtTime(0.3, this.ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.2);
            osc.connect(gain);
            gain.connect(this.sfxGain);
            osc.start();
            osc.stop(this.ctx.currentTime + 0.2);
        } catch (e) {}
    },

    // 播放背景音乐（简单的循环旋律）
    startMusic() {
        if (!this.ctx || !this.musicEnabled) return;
        this.stopMusic();

        // 简单的8-bit风格旋律（C大调）
        const melody = [
            { note: 262, dur: 0.2 }, { note: 330, dur: 0.2 }, { note: 392, dur: 0.2 }, { note: 523, dur: 0.3 },
            { note: 392, dur: 0.2 }, { note: 330, dur: 0.2 }, { note: 262, dur: 0.3 },
            { note: 294, dur: 0.2 }, { note: 349, dur: 0.2 }, { note: 440, dur: 0.2 }, { note: 587, dur: 0.3 },
            { note: 440, dur: 0.2 }, { note: 349, dur: 0.2 }, { note: 294, dur: 0.3 },
        ];

        let noteIndex = 0;
        const playNextNote = () => {
            if (!this.musicEnabled || !this.ctx) return;
            const note = melody[noteIndex % melody.length];
            this.playMusicNote(note.note, note.dur);
            noteIndex++;
            this.musicInterval = setTimeout(playNextNote, note.dur * 1000);
        };
        playNextNote();
    },

    // 播放单个音乐音符
    playMusicNote(frequency, duration) {
        if (!this.ctx || !this.musicEnabled) return;
        try {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.value = frequency;
            gain.gain.setValueAtTime(0.15, this.ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration * 0.9);
            osc.connect(gain);
            gain.connect(this.musicGain);
            osc.start();
            osc.stop(this.ctx.currentTime + duration);
        } catch (e) {}
    },

    // 停止音乐
    stopMusic() {
        if (this.musicInterval) {
            clearTimeout(this.musicInterval);
            this.musicInterval = null;
        }
    }
};
