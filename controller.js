/**
 * Super Multiplayer Shooter - Phone Controller
 * Professional WebSocket-based game controller
 * Author: GitHub Copilot
 * Date: October 17, 2025
 */

class GameController {
    constructor() {
        // Connection state
        this.ws = null;
        this.connected = false;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
        this.reconnectDelay = 2000;
        this.heartbeatInterval = null;
        this.lastPingTime = 0;
        this.pingValue = 0;

        // Player state
        this.playerId = null;
        this.playerNumber = 0;
        this.playerName = '';
        this.playerColor = '#ff6b6b';
        this.serverIp = '';

        // Input state
        this.inputState = {
            moveX: 0,
            moveY: 0,
            aimX: 0,
            aimY: 0,
            shooting: false,
            jumping: false,
            grenade: false,
            reload: false,
            melee: false,
            emote: false,
            scoreboard: false
        };

        // Joystick instances
        this.moveJoystick = null;
        this.aimJoystick = null;

        // UI Elements
        this.screens = {
            connection: document.getElementById('connection-screen'),
            waiting: document.getElementById('waiting-screen'),
            controller: document.getElementById('controller-screen')
        };

        // Settings
        this.sendRate = 60; // Send input 60 times per second
        this.lastSendTime = 0;
        this.inputChanged = false;

        this.init();
    }

    init() {
        this.setupEventListeners();
        this.loadSavedSettings();
        this.setupJoysticks();
        this.startInputLoop();
    }

    // ==================== CONNECTION ====================

    setupEventListeners() {
        // Connection screen
        document.getElementById('connect-btn').addEventListener('click', () => this.connect());
        document.getElementById('server-ip').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.connect();
        });
        document.getElementById('player-name').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.connect();
        });

        // Waiting screen
        document.getElementById('disconnect-btn').addEventListener('click', () => this.disconnect());

        // Controller buttons
        document.getElementById('jump-btn').addEventListener('touchstart', (e) => {
            e.preventDefault();
            this.setInput('jumping', true);
            this.vibrate(50);
        });
        document.getElementById('jump-btn').addEventListener('touchend', (e) => {
            e.preventDefault();
            this.setInput('jumping', false);
        });

        document.getElementById('grenade-btn').addEventListener('touchstart', (e) => {
            e.preventDefault();
            this.setInput('grenade', true);
            this.vibrate(80);
        });
        document.getElementById('grenade-btn').addEventListener('touchend', (e) => {
            e.preventDefault();
            this.setInput('grenade', false);
        });

        document.getElementById('reload-btn').addEventListener('touchstart', (e) => {
            e.preventDefault();
            this.setInput('reload', true);
            this.vibrate(100);
        });
        document.getElementById('reload-btn').addEventListener('touchend', (e) => {
            e.preventDefault();
            this.setInput('reload', false);
        });

        document.getElementById('melee-btn').addEventListener('touchstart', (e) => {
            e.preventDefault();
            this.setInput('melee', true);
            this.vibrate(120);
        });
        document.getElementById('melee-btn').addEventListener('touchend', (e) => {
            e.preventDefault();
            this.setInput('melee', false);
        });

        // Quick actions
        document.getElementById('emote-btn').addEventListener('click', () => {
            this.sendEmote();
            this.vibrate(50);
        });

        document.getElementById('scoreboard-btn').addEventListener('touchstart', (e) => {
            e.preventDefault();
            this.setInput('scoreboard', true);
        });
        document.getElementById('scoreboard-btn').addEventListener('touchend', (e) => {
            e.preventDefault();
            this.setInput('scoreboard', false);
        });

        document.getElementById('menu-btn').addEventListener('click', () => {
            this.sendMenuToggle();
        });

        // Prevent default touch behaviors
        document.addEventListener('touchmove', (e) => {
            if (e.target.closest('.joystick-zone') || e.target.closest('.action-btn')) {
                e.preventDefault();
            }
        }, { passive: false });
    }

    connect() {
        const ipInput = document.getElementById('server-ip');
        const nameInput = document.getElementById('player-name');
        
        // Check if IP is provided in URL parameter (from QR code)
        const urlParams = new URLSearchParams(window.location.search);
        const ipFromUrl = urlParams.get('ip');
        
        // Use IP from URL if available, otherwise from input field
        this.serverIp = ipFromUrl || ipInput.value.trim();
        this.playerName = nameInput.value.trim() || 'Player';

        // If IP came from URL, auto-fill the input field
        if (ipFromUrl && ipInput) {
            ipInput.value = ipFromUrl;
        }

        if (!this.serverIp) {
            this.showStatus('Please enter TV IP address', 'error');
            return;
        }

        // Validate IP format (basic)
        const ipPattern = /^(\d{1,3}\.){3}\d{1,3}$/;
        if (!ipPattern.test(this.serverIp)) {
            this.showStatus('Invalid IP address format', 'error');
            return;
        }

        this.showStatus('Connecting...', 'info');

        try {
            // Connect to WebSocket server
            this.ws = new WebSocket(`ws://${this.serverIp}:8080/controller`);

            this.ws.onopen = () => this.onConnected();
            this.ws.onmessage = (event) => this.onMessage(event);
            this.ws.onerror = (error) => this.onError(error);
            this.ws.onclose = () => this.onDisconnected();

            // Save settings
            this.saveSettings();

        } catch (error) {
            this.showStatus(`Connection failed: ${error.message}`, 'error');
        }
    }

    onConnected() {
        console.log('WebSocket connected');
        this.connected = true;
        this.reconnectAttempts = 0;

        // Send handshake
        this.send({
            type: 'handshake',
            playerName: this.playerName,
            timestamp: Date.now()
        });

        this.showStatus('Connected! Waiting for assignment...', 'success');
        this.startHeartbeat();
    }

    onMessage(event) {
        try {
            const data = JSON.parse(event.data);

            switch (data.type) {
                case 'assigned':
                    this.onPlayerAssigned(data);
                    break;

                case 'gameStart':
                    this.onGameStart(data);
                    break;

                case 'gameState':
                    this.updateGameState(data);
                    break;

                case 'pong':
                    this.onPong();
                    break;

                case 'damage':
                    this.onDamageTaken(data);
                    break;

                case 'error':
                    this.showStatus(data.message, 'error');
                    break;

                default:
                    console.log('Unknown message type:', data.type);
            }
        } catch (error) {
            console.error('Error parsing message:', error);
        }
    }

    onPlayerAssigned(data) {
        this.playerId = data.playerId;
        this.playerNumber = data.playerNumber;
        this.playerColor = data.playerColor || this.getPlayerColor(this.playerNumber);

        console.log(`Assigned as Player ${this.playerNumber}`);

        // Update UI
        document.getElementById('player-badge').querySelector('.player-number').textContent = `P${this.playerNumber}`;
        document.getElementById('player-badge').querySelector('.player-number').style.background = this.playerColor;
        document.getElementById('player-badge').querySelector('.player-name').textContent = this.playerName;

        // Show waiting screen
        this.showScreen('waiting');
    }

    onGameStart(data) {
        console.log('Game started!');
        
        // Update player indicator
        const indicator = document.getElementById('player-indicator');
        indicator.textContent = `P${this.playerNumber}`;
        indicator.style.background = this.playerColor;
        
        document.getElementById('player-name-display').textContent = this.playerName;

        // Show controller screen
        this.showScreen('controller');
        this.vibrate([100, 50, 100]);
    }

    updateGameState(data) {
        // Update health
        if (data.health !== undefined) {
            document.getElementById('health-display').textContent = `❤️ ${data.health}`;
        }

        // Update ammo
        if (data.ammo !== undefined) {
            document.getElementById('ammo-display').textContent = `🔫 ${data.ammo}`;
        }

        // Update other game state as needed
    }

    onPong() {
        this.pingValue = Date.now() - this.lastPingTime;
        const pingElement = document.getElementById('ping-display');
        pingElement.textContent = `${this.pingValue}ms`;
        
        // Color code ping
        pingElement.className = 'ping';
        if (this.pingValue < 30) {
            pingElement.classList.add('good');
        } else if (this.pingValue < 60) {
            pingElement.classList.add('medium');
        } else {
            pingElement.classList.add('bad');
        }
    }

    onDamageTaken(data) {
        // Visual feedback
        const overlay = document.getElementById('damage-feedback');
        overlay.classList.add('damage');
        setTimeout(() => overlay.classList.remove('damage'), 300);

        // Haptic feedback
        this.vibrate([50, 30, 50, 30, 100]);
    }

    onError(error) {
        console.error('WebSocket error:', error);
        this.showStatus('Connection error. Please check TV IP address.', 'error');
    }

    onDisconnected() {
        console.log('WebSocket disconnected');
        this.connected = false;
        this.stopHeartbeat();

        if (this.screens.controller.classList.contains('active') || 
            this.screens.waiting.classList.contains('active')) {
            
            // Try to reconnect
            if (this.reconnectAttempts < this.maxReconnectAttempts) {
                this.reconnectAttempts++;
                this.showStatus(`Reconnecting... (${this.reconnectAttempts}/${this.maxReconnectAttempts})`, 'info');
                
                setTimeout(() => {
                    if (!this.connected) {
                        this.connect();
                    }
                }, this.reconnectDelay);
            } else {
                this.showStatus('Connection lost. Please reconnect.', 'error');
                this.showScreen('connection');
            }
        }
    }

    disconnect() {
        if (this.ws) {
            this.ws.close();
            this.ws = null;
        }
        this.connected = false;
        this.stopHeartbeat();
        this.showScreen('connection');
        this.showStatus('Disconnected', 'info');
    }

    send(data) {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify(data));
            return true;
        }
        return false;
    }

    // ==================== JOYSTICK CONTROL ====================

    setupJoysticks() {
        // Movement joystick (left)
        this.moveJoystick = nipplejs.create({
            zone: document.getElementById('move-joystick'),
            mode: 'static',
            position: { left: '50%', top: '50%' },
            color: '#ff4757',
            size: 120,
            threshold: 0.1
        });

        this.moveJoystick.on('move', (evt, data) => {
            if (data.distance > 0) {
                const angle = data.angle.radian;
                const force = Math.min(data.distance / 60, 1); // Normalize to 0-1
                
                this.setInput('moveX', Math.cos(angle) * force);
                this.setInput('moveY', Math.sin(angle) * force);
            }
        });

        this.moveJoystick.on('end', () => {
            this.setInput('moveX', 0);
            this.setInput('moveY', 0);
        });

        // Aim/Shoot joystick (right)
        this.aimJoystick = nipplejs.create({
            zone: document.getElementById('aim-joystick'),
            mode: 'static',
            position: { left: '50%', top: '50%' },
            color: '#ff4757',
            size: 120,
            threshold: 0.1
        });

        this.aimJoystick.on('move', (evt, data) => {
            if (data.distance > 0) {
                const angle = data.angle.radian;
                const force = Math.min(data.distance / 60, 1);
                
                this.setInput('aimX', Math.cos(angle) * force);
                this.setInput('aimY', Math.sin(angle) * force);
                
                // Auto-shoot when aiming (like the original mobile controls)
                this.setInput('shooting', force > 0.3);
            }
        });

        this.aimJoystick.on('end', () => {
            this.setInput('aimX', 0);
            this.setInput('aimY', 0);
            this.setInput('shooting', false);
        });
    }

    // ==================== INPUT MANAGEMENT ====================

    setInput(key, value) {
        if (this.inputState[key] !== value) {
            this.inputState[key] = value;
            this.inputChanged = true;
        }
    }

    startInputLoop() {
        const loop = () => {
            const now = Date.now();
            const deltaTime = now - this.lastSendTime;

            // Send input at specified rate (default 60 FPS)
            if (this.connected && this.inputChanged && deltaTime >= (1000 / this.sendRate)) {
                this.sendInput();
                this.lastSendTime = now;
                this.inputChanged = false;
            }

            requestAnimationFrame(loop);
        };

        requestAnimationFrame(loop);
    }

    sendInput() {
        this.send({
            type: 'input',
            playerId: this.playerId,
            ...this.inputState,
            timestamp: Date.now()
        });
    }

    sendEmote() {
        this.send({
            type: 'emote',
            playerId: this.playerId,
            emoteId: 0 // Can be expanded for multiple emotes
        });
    }

    sendMenuToggle() {
        this.send({
            type: 'menu',
            playerId: this.playerId
        });
    }

    // ==================== HEARTBEAT ====================

    startHeartbeat() {
        this.heartbeatInterval = setInterval(() => {
            if (this.connected) {
                this.lastPingTime = Date.now();
                this.send({
                    type: 'ping',
                    timestamp: this.lastPingTime
                });
            }
        }, 1000); // Ping every second
    }

    stopHeartbeat() {
        if (this.heartbeatInterval) {
            clearInterval(this.heartbeatInterval);
            this.heartbeatInterval = null;
        }
    }

    // ==================== UI HELPERS ====================

    showScreen(screenName) {
        Object.keys(this.screens).forEach(key => {
            this.screens[key].classList.remove('active');
        });

        if (this.screens[screenName]) {
            this.screens[screenName].classList.add('active');
        }
    }

    showStatus(message, type = 'info') {
        const statusEl = document.getElementById('status-message');
        statusEl.textContent = message;
        statusEl.className = `status-message ${type}`;
    }

    getPlayerColor(playerNumber) {
        const colors = [
            '#ff6b6b', // Red
            '#4ecdc4', // Cyan
            '#ffe66d', // Yellow
            '#a8e6cf', // Green
            '#ff88dc', // Pink
            '#95e1d3', // Mint
            '#ffa07a', // Orange
            '#87ceeb'  // Sky Blue
        ];
        return colors[(playerNumber - 1) % colors.length];
    }

    vibrate(pattern) {
        if ('vibrate' in navigator) {
            navigator.vibrate(pattern);
        }
    }

    // ==================== SETTINGS ====================

    saveSettings() {
        localStorage.setItem('gameController_serverIp', this.serverIp);
        localStorage.setItem('gameController_playerName', this.playerName);
    }

    loadSavedSettings() {
        const savedIp = localStorage.getItem('gameController_serverIp');
        const savedName = localStorage.getItem('gameController_playerName');

        if (savedIp) {
            document.getElementById('server-ip').value = savedIp;
        }

        if (savedName) {
            document.getElementById('player-name').value = savedName;
        }
    }
}

// ==================== INITIALIZATION ====================

// Prevent zoom on double tap
let lastTouchEnd = 0;
document.addEventListener('touchend', (event) => {
    const now = Date.now();
    if (now - lastTouchEnd <= 300) {
        event.preventDefault();
    }
    lastTouchEnd = now;
}, false);

// Prevent pull-to-refresh
document.body.addEventListener('touchmove', (e) => {
    if (e.touches.length > 1) {
        e.preventDefault();
    }
}, { passive: false });

// Lock screen orientation to landscape on controller screen
function lockOrientation() {
    if (screen.orientation && screen.orientation.lock) {
        screen.orientation.lock('landscape').catch(() => {
            console.log('Orientation lock not supported');
        });
    }
}

// Initialize controller when DOM is ready
let controller;

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        controller = new GameController();
        autoFillIPFromURL();
    });
} else {
    controller = new GameController();
    autoFillIPFromURL();
}

// Auto-fill IP address from URL parameter (for QR code scanning)
function autoFillIPFromURL() {
    const urlParams = new URLSearchParams(window.location.search);
    const ipFromUrl = urlParams.get('ip');
    
    if (ipFromUrl) {
        const ipInput = document.getElementById('server-ip');
        if (ipInput) {
            ipInput.value = ipFromUrl;
            console.log(`Auto-filled IP from URL: ${ipFromUrl}`);
        }
    }
}

// Keep screen awake
if ('wakeLock' in navigator) {
    let wakeLock = null;

    const requestWakeLock = async () => {
        try {
            wakeLock = await navigator.wakeLock.request('screen');
            console.log('Wake Lock is active');
        } catch (err) {
            console.error(`${err.name}, ${err.message}`);
        }
    };

    requestWakeLock();

    document.addEventListener('visibilitychange', () => {
        if (wakeLock !== null && document.visibilityState === 'visible') {
            requestWakeLock();
        }
    });
}

// Export for debugging
window.gameController = controller;
