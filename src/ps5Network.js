/**
 * Zero-dependency Dual-Transport Network Layer for "Play it as PS5" Console Mode.
 *
 * Works 100% client-side on static HTTPS hosting (https://turborivalsgame.vercel.app):
 *   1. Instant Signaling & Relay via pure-JS MQTT 3.1.1 over Secure WebSockets (WSS)
 *      with automatic failover from EMQX to Mosquitto (encoded via 'B' room code prefix).
 *   2. Same-origin BroadcastChannel (0ms for same-browser multi-tab testing/offline).
 *   3. Automatic WebRTC P2P DataChannel upgrade (~3–8ms latency on LAN/Wi-Fi).
 *      Falls back seamlessly to WSS relay on symmetric cellular NATs (Jio/Airtel 4G/5G).
 */

const MQTT_BROKERS = [
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

const textEnc = new TextEncoder();
const textDec = new TextDecoder();

function randomId(prefix = 'tr') {
  const bytes = new Uint8Array(5);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return `${prefix}_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export function normalizeRoomCode(raw) {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function brokerIndexForCode(code) {
  return code && code.startsWith('B') ? 1 : 0;
}

function generateNumericCode() {
  return String(1000 + Math.floor(Math.random() * 9000));
}

export function getJoinBaseUrl() {
  if (typeof window === 'undefined' || !window.location || window.location.protocol === 'file:') {
    return 'https://turborivalsgame.vercel.app/';
  }
  return `${window.location.origin}${window.location.pathname}`;
}

// =========================================================================
// Pure-JS MQTT 3.1.1 over Secure WebSockets (WSS)
// =========================================================================
function encodeMqttString(str) {
  const bytes = textEnc.encode(str);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >>> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function encodeRemainingLength(len) {
  const out = [];
  let x = len;
  do {
    let digit = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) digit |= 0x80;
    out.push(digit);
  } while (x > 0);
  return out;
}

function buildPacket(headerByte, payloadParts) {
  let bodyLen = 0;
  for (const p of payloadParts) bodyLen += p.length;
  const rem = encodeRemainingLength(bodyLen);
  const packet = new Uint8Array(1 + rem.length + bodyLen);
  packet[0] = headerByte;
  packet.set(rem, 1);
  let off = 1 + rem.length;
  for (const p of payloadParts) {
    packet.set(p, off);
    off += p.length;
  }
  return packet;
}

class MqttWsClient {
  constructor(url, clientId) {
    this.url = url;
    this.clientId = clientId;
    this.ws = null;
    this.connected = false;
    this.disposed = false;
    this.packetId = 1;
    this.subscriptions = new Set();
    this._rxBuf = new Uint8Array(0);
    this._pingTimer = null;
    this._reconnectTimer = null;
    this._connectWaiters = [];
    this.onMessage = null;
    this.onStatus = null;
  }

  connect(timeoutMs = 4500) {
    if (this.disposed) return Promise.reject(new Error('Disposed'));
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this._closeSocketOnly();
          reject(new Error('MQTT connect timeout'));
        }
      }, timeoutMs);

      const finish = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) reject(err);
        else resolve();
      };

      this._connectWaiters.push(finish);
      this._openSocket();
    });
  }

  _openSocket() {
    if (this.disposed) return;
    this._closeSocketOnly();
    this._rxBuf = new Uint8Array(0);
    this.connected = false;

    let ws;
    try {
      ws = new WebSocket(this.url, ['mqtt']);
      ws.binaryType = 'arraybuffer';
    } catch (err) {
      this._flushWaiters(err);
      this._scheduleReconnect();
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws || this.disposed) return;
      const protoName = encodeMqttString('MQTT');
      const fixedMeta = new Uint8Array([
        0x04, // Protocol Level 4 (MQTT 3.1.1)
        0x02, // Clean Session
        0x00, 30, // Keepalive 30s
      ]);
      const cidBytes = encodeMqttString(this.clientId);
      const pkt = buildPacket(0x10, [protoName, fixedMeta, cidBytes]);
      ws.send(pkt);
    };

    ws.onmessage = (ev) => {
      if (this.ws !== ws || this.disposed) return;
      if (!(ev.data instanceof ArrayBuffer)) return;
      const chunk = new Uint8Array(ev.data);
      const merged = new Uint8Array(this._rxBuf.length + chunk.length);
      merged.set(this._rxBuf, 0);
      merged.set(chunk, this._rxBuf.length);
      this._rxBuf = merged;
      this._parseBuffer();
    };

    ws.onerror = () => {
      if (!this.connected) {
        this._flushWaiters(new Error('MQTT WebSocket error'));
      }
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      const wasConnected = this.connected;
      this.connected = false;
      this._clearPing();
      if (!wasConnected) this._flushWaiters(new Error('MQTT closed before CONNACK'));
      if (!this.disposed) {
        if (this.onStatus) this.onStatus('reconnecting');
        this._scheduleReconnect();
      }
    };
  }

  _flushWaiters(err) {
    const waiters = this._connectWaiters.splice(0);
    for (const fn of waiters) fn(err);
  }

  _parseBuffer() {
    let buf = this._rxBuf;
    let offset = 0;

    while (offset < buf.length) {
      if (buf.length - offset < 2) break;
      const header = buf[offset];
      const pktType = (header >>> 4) & 0x0f;

      let mult = 1;
      let remLen = 0;
      let lenBytes = 0;
      let complete = false;
      while (offset + 1 + lenBytes < buf.length && lenBytes < 4) {
        const digit = buf[offset + 1 + lenBytes];
        lenBytes++;
        remLen += (digit & 0x7f) * mult;
        mult *= 128;
        if ((digit & 0x80) === 0) {
          complete = true;
          break;
        }
      }
      if (!complete) break;

      const totalLen = 1 + lenBytes + remLen;
      if (buf.length - offset < totalLen) break;

      const bodyStart = offset + 1 + lenBytes;
      const bodyEnd = bodyStart + remLen;
      const body = buf.subarray(bodyStart, bodyEnd);
      offset += totalLen;

      if (pktType === 2 && remLen >= 2) {
        // CONNACK
        const rc = body[1];
        if (rc === 0) {
          this.connected = true;
          this._startPing();
          for (const topic of this.subscriptions) this._sendSubscribe(topic);
          if (this.onStatus) this.onStatus('connected');
          this._flushWaiters(null);
        } else {
          this._flushWaiters(new Error(`MQTT CONNACK refused (${rc})`));
        }
      } else if (pktType === 3) {
        // PUBLISH
        const qos = (header >>> 1) & 0x03;
        if (body.length < 2) continue;
        const topicLen = (body[0] << 8) | body[1];
        let p = 2 + topicLen;
        if (p > body.length) continue;
        const topic = textDec.decode(body.subarray(2, p));
        if (qos > 0) p += 2; // Skip 2-byte Packet Identifier
        if (p > body.length) continue;
        const payload = textDec.decode(body.subarray(p));
        if (this.onMessage) this.onMessage(topic, payload);
      }
      // SUBACK (9) and PINGRESP (13) are safely ignored
    }

    this._rxBuf = offset > 0 ? buf.slice(offset) : buf;
  }

  _startPing() {
    this._clearPing();
    this._pingTimer = setInterval(() => {
      if (this.connected && this.ws && this.ws.readyState === WebSocket.OPEN) {
        try { this.ws.send(new Uint8Array([0xc0, 0x00])); } catch { }
      }
    }, 20000);
  }

  _clearPing() {
    if (this._pingTimer) {
      clearInterval(this._pingTimer);
      this._pingTimer = null;
    }
  }

  _scheduleReconnect() {
    if (this.disposed || this._reconnectTimer) return;
    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null;
      if (!this.disposed && !this.connected) this._openSocket();
    }, 2000);
  }

  _sendSubscribe(topic) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.connected) return;
    const pid = this.packetId++;
    if (this.packetId > 65000) this.packetId = 1;
    const pidBytes = new Uint8Array([(pid >>> 8) & 0xff, pid & 0xff]);
    const topicBytes = encodeMqttString(topic);
    const qosByte = new Uint8Array([0x00]); // QoS 0
    const pkt = buildPacket(0x82, [pidBytes, topicBytes, qosByte]);
    try { this.ws.send(pkt); } catch { }
  }

  subscribe(topic) {
    this.subscriptions.add(topic);
    if (this.connected) this._sendSubscribe(topic);
  }

  publish(topic, payloadStr) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.connected) return false;
    const topicBytes = encodeMqttString(topic);
    const payloadBytes = textEnc.encode(payloadStr);
    const pkt = buildPacket(0x30, [topicBytes, payloadBytes]); // QoS 0, retain=false
    try {
      this.ws.send(pkt);
      return true;
    } catch {
      return false;
    }
  }

  _closeSocketOnly() {
    this._clearPing();
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null;
      try {
        if (ws.readyState === WebSocket.OPEN) ws.send(new Uint8Array([0xe0, 0x00]));
        ws.close();
      } catch { }
    }
  }

  close() {
    this.disposed = true;
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
    this._flushWaiters(new Error('Closed'));
    this._closeSocketOnly();
    this.connected = false;
  }
}

// Helper for small BroadcastChannel dedupe ring
class DedupeRing {
  constructor(limit = 64) {
    this.limit = limit;
    this.seen = new Set();
    this.order = [];
  }

  check(key) {
    if (!key) return false;
    if (this.seen.has(key)) return true;
    this.seen.add(key);
    this.order.push(key);
    if (this.order.length > this.limit) this.seen.delete(this.order.shift());
    return false;
  }
}

const MAX_SLOTS = 4;

// =========================================================================
// PS5 Host (Laptop / TV / Hosting Phone)
// =========================================================================
export class PS5Host {
  constructor() {
    this.active = false;
    this.code = '';
    this.joinUrl = '';
    this.brokerIdx = 0;
    this.cid = randomId('host');
    this.mqtt = null;
    this.bc = null;
    this.slots = [null, null, null, null]; // Up to 4 wireless controllers (P1–P4)
    this.maxSlots = 2; // Host enforces selected player count (1..4)
    this.status = 'idle'; // 'idle' | 'connecting' | 'online' | 'local-only' | 'error'
    this._watchdog = null;
    this._lastStatePayload = null;
    this._dedupe = new DedupeRing();

    this.onInput = null;        // (slot, inputState) => void
    this.onAction = null;       // (slot, action, payload) => void
    this.onSlotsChange = null;  // (slotsSummary) => void
    this.onStatusChange = null; // (status, code) => void
  }

  get _topicIn() { return `turborivals/ps5/v1/${this.code}/to-host`; }
  get _topicOut() { return `turborivals/ps5/v1/${this.code}/to-ctrl`; }

  async start() {
    this.stop();
    this.active = true;
    this._setStatus('connecting');

    const baseDigits = generateNumericCode();
    let connected = false;
    this.brokerIdx = 0;
    this.code = baseDigits;

    // Try primary broker (EMQX), fail over automatically to backup (Mosquitto + 'B' prefix)
    for (let idx = 0; idx < MQTT_BROKERS.length; idx++) {
      if (!this.active) return null;
      const attemptCode = idx === 0 ? baseDigits : `B${baseDigits}`;
      const client = new MqttWsClient(MQTT_BROKERS[idx], randomId('trh'));
      try {
        await client.connect(4000);
        if (!this.active) {
          client.close();
          return null;
        }
        this.brokerIdx = idx;
        this.code = attemptCode;
        this.mqtt = client;
        this._attachMqttHandlers(client);
        client.subscribe(this._topicIn);
        connected = true;
        break;
      } catch {
        client.close();
      }
    }

    if (!this.active) return null;
    this._openBroadcastChannel();
    this.joinUrl = `${getJoinBaseUrl()}?ps5=${this.code}`;
    this._setStatus(connected ? 'online' : 'local-only');
    this._startWatchdog();
    this._emitSlots();
    return { code: this.code, joinUrl: this.joinUrl, status: this.status };
  }

  _attachMqttHandlers(client) {
    client.onMessage = (_topic, payload) => this._handleRawMessage(payload, 'relay');
    client.onStatus = (st) => {
      if (!this.active) return;
      if (st === 'connected') this._setStatus('online');
      else if (st === 'reconnecting') this._setStatus('connecting');
    };
  }

  _openBroadcastChannel() {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      this.bc = new BroadcastChannel(`trps5-room-${this.code}`);
      this.bc.onmessage = (ev) => {
        if (typeof ev.data === 'string') this._handleRawMessage(ev.data, 'relay');
      };
    } catch { }
  }

  _sendSignal(msg) {
    const wrapped = { ...msg, from: this.cid, id: msg.id || randomId('hs') };
    const raw = JSON.stringify(wrapped);
    if (this.mqtt && this.mqtt.connected) this.mqtt.publish(this._topicOut, raw);
    if (this.bc) {
      try { this.bc.postMessage(raw); } catch { }
    }
  }

  _sendToSlot(slotIdx, msg, allowRelay = true) {
    const slot = this.slots[slotIdx];
    if (!slot) return;
    const raw = JSON.stringify({ ...msg, id: msg.id || randomId('ht'), to: slot.cid, from: this.cid });
    if (slot.dc && slot.dc.readyState === 'open') {
      try {
        slot.dc.send(raw);
        return;
      } catch {
        // Fall through to relay if DataChannel send fails
        slot.transport = 'relay';
        this._emitSlots();
      }
    }
    if (allowRelay) {
      if (this.mqtt && this.mqtt.connected) this.mqtt.publish(this._topicOut, raw);
      if (this.bc) {
        try { this.bc.postMessage(raw); } catch { }
      }
    }
  }

  _handleRawMessage(raw, via) {
    if (!this.active) return;
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || msg.from === this.cid) return;
    if (msg.id && this._dedupe.check(msg.id)) return;

    const now = performance.now();

    if (msg.t === 'hello') {
      this._handleHello(msg, now);
      return;
    }

    const slotIdx = this.slots.findIndex((s) => s && s.cid === msg.from);
    if (slotIdx === -1) return;
    const slot = this.slots[slotIdx];
    slot.lastSeen = now;

    // Always promote slot transport to 'p2p' when ANY packet arrives over WebRTC DataChannel
    if (via === 'p2p' && slot.transport !== 'p2p') {
      slot.transport = 'p2p';
      this._emitSlots();
    }

    if (msg.t === 'in') {
      if (this.onInput) {
        const st = Number(msg.st) || 0;
        this.onInput(slotIdx, {
          throttle: Math.max(0, Math.min(1, Number(msg.th) || 0)),
          brake: Math.max(0, Math.min(1, Number(msg.br) || 0)),
          left: st > 0 ? Math.min(1, st) : 0,
          right: st < 0 ? Math.min(1, -st) : 0,
          handbrake: !!msg.hb,
          turbo: !!msg.tb,
          lookBack: !!msg.lb,
        });
      }
    } else if (msg.t === 'act') {
      if (msg.a === 'swapSlot') {
        this._handleSlotSwap(slotIdx);
      } else if (this.onAction) {
        this.onAction(slotIdx, msg.a, msg.p);
      }
    } else if (msg.t === 'ping') {
      this._sendToSlot(slotIdx, { t: 'pong', ts: msg.ts, tr: slot.transport, id: randomId('pg') });
      if (Number.isFinite(msg.rtt)) {
        slot.rtt = Math.max(0, Math.round(msg.rtt));
        this._emitSlots();
      }
    } else if (msg.t === 'rtc_answer') {
      this._handleRtcAnswer(slot, msg.sdp);
    } else if (msg.t === 'rtc_ice') {
      this._handleRtcIce(slot, msg.cand);
    } else if (msg.t === 'bye') {
      this._dropSlot(slotIdx);
    }
  }

  setMaxSlots(n) {
    const cap = Math.max(1, Math.min(MAX_SLOTS, Math.floor(Number(n) || 2)));
    this.maxSlots = cap;
    let changed = false;
    for (let i = cap; i < MAX_SLOTS; i++) {
      if (this.slots[i]) {
        this._sendToSlot(i, { t: 'kicked' });
        this._closeSlotRtc(this.slots[i]);
        this.slots[i] = null;
        if (this.onInput) {
          this.onInput(i, { throttle: 0, brake: 0, left: 0, right: 0, handbrake: false, turbo: false, lookBack: false });
        }
        changed = true;
      }
    }
    if (changed) this._emitSlots();
  }

  _handleHello(msg, now) {
    const cap = Math.max(1, Math.min(MAX_SLOTS, this.maxSlots || MAX_SLOTS));
    let slotIdx = this.slots.findIndex((s, i) => i < cap && s && s.cid === msg.from);
    if (slotIdx === -1) {
      const pref = Number(msg.pref);
      if (Number.isInteger(pref) && pref >= 0 && pref < cap && !this.slots[pref]) {
        slotIdx = pref;
      } else {
        slotIdx = this.slots.findIndex((s, i) => i < cap && !s);
      }
    }

    if (slotIdx === -1 || slotIdx >= cap) {
      this._sendSignal({ t: 'full', to: msg.from, max: cap });
      return;
    }

    const existing = this.slots[slotIdx];
    const cleanName = String(msg.name || `PLAYER ${slotIdx + 1}`).toUpperCase().slice(0, 14);
    if (!existing) {
      this.slots[slotIdx] = {
        cid: msg.from,
        name: cleanName,
        lastSeen: now,
        transport: 'relay',
        rtt: null,
        pc: null,
        dc: null,
        iceQueue: [],
        remoteDescSet: false,
      };
      this._emitSlots();
      this._startWebRTC(slotIdx);
    } else {
      existing.name = cleanName;
      existing.lastSeen = now;
      // Recover WebRTC P2P cleanly if controller retried after a network hiccup
      const pcState = existing.pc?.connectionState;
      if (!existing.pc || pcState === 'failed' || pcState === 'disconnected' || pcState === 'closed') {
        existing.transport = 'relay';
        this._startWebRTC(slotIdx);
      }
      this._emitSlots();
    }

    this._sendToSlot(slotIdx, {
      t: 'welcome',
      slot: slotIdx,
      max: cap,
      name: cleanName,
      code: this.code,
      state: this._lastStatePayload,
      id: randomId('wl'),
    });
  }

  _handleSlotSwap(fromIdx) {
    const cap = Math.max(1, Math.min(MAX_SLOTS, this.maxSlots || MAX_SLOTS));
    const slot = this.slots[fromIdx];
    if (!slot || cap <= 1) return;
    let targetIdx = -1;
    for (let offset = 1; offset < cap; offset++) {
      const cand = (fromIdx + offset) % cap;
      if (!this.slots[cand]) {
        targetIdx = cand;
        break;
      }
    }
    if (targetIdx === -1) return;
    this.slots[targetIdx] = slot;
    this.slots[fromIdx] = null;
    if (this.onInput) this.onInput(fromIdx, { throttle: 0, brake: 0, left: 0, right: 0, handbrake: false, turbo: false, lookBack: false });
    this._sendToSlot(targetIdx, { t: 'welcome', slot: targetIdx, max: cap, name: slot.name, code: this.code, state: this._lastStatePayload, id: randomId('sw') });
    this._emitSlots();
  }

  async _startWebRTC(slotIdx) {
    if (typeof RTCPeerConnection === 'undefined') return;
    const slot = this.slots[slotIdx];
    if (!slot) return;
    this._closeSlotRtc(slot);

    let pc;
    try {
      pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    } catch {
      return;
    }
    slot.pc = pc;
    slot.remoteDescSet = false;
    slot.iceQueue = [];

    const dc = pc.createDataChannel('ps5', { ordered: true });
    slot.dc = dc;

    dc.onopen = () => {
      if (this.slots[slotIdx] !== slot) return;
      slot.transport = 'p2p';
      this._emitSlots();
    };
    dc.onmessage = (ev) => {
      if (typeof ev.data === 'string') this._handleRawMessage(ev.data, 'p2p');
    };
    dc.onclose = () => {
      if (this.slots[slotIdx] !== slot) return;
      slot.transport = 'relay';
      this._emitSlots();
    };

    pc.onicecandidate = (ev) => {
      if (ev.candidate && this.slots[slotIdx] === slot) {
        this._sendSignal({ t: 'rtc_ice', to: slot.cid, cand: ev.candidate });
      }
    };
    const fallbackToRelay = () => {
      if (this.slots[slotIdx] !== slot) return;
      if (slot.dc) {
        try { slot.dc.onopen = slot.dc.onmessage = slot.dc.onclose = null; slot.dc.close(); } catch {}
        slot.dc = null;
      }
      if (slot.transport !== 'relay') {
        slot.transport = 'relay';
        this._emitSlots();
      }
    };
    pc.onconnectionstatechange = () => {
      if (this.slots[slotIdx] !== slot) return;
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected' || pc.connectionState === 'closed') {
        fallbackToRelay();
      }
    };
    pc.oniceconnectionstatechange = () => {
      if (this.slots[slotIdx] !== slot) return;
      if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'closed') {
        fallbackToRelay();
      }
    };

    try {
      const offer = await pc.createOffer();
      if (this.slots[slotIdx] !== slot || !this.active) return;
      await pc.setLocalDescription(offer);
      this._sendSignal({ t: 'rtc_offer', to: slot.cid, sdp: pc.localDescription });
    } catch { }
  }

  async _handleRtcAnswer(slot, sdp) {
    if (!slot.pc || !sdp) return;
    try {
      await slot.pc.setRemoteDescription(sdp);
      slot.remoteDescSet = true;
      for (const c of slot.iceQueue.splice(0)) {
        try { await slot.pc.addIceCandidate(c); } catch { }
      }
    } catch { }
  }

  async _handleRtcIce(slot, cand) {
    if (!slot.pc || !cand) return;
    if (!slot.remoteDescSet) {
      slot.iceQueue.push(cand);
      return;
    }
    try { await slot.pc.addIceCandidate(cand); } catch { }
  }

  _closeSlotRtc(slot) {
    if (!slot) return;
    if (slot.dc) {
      try { slot.dc.onopen = slot.dc.onmessage = slot.dc.onclose = null; slot.dc.close(); } catch { }
      slot.dc = null;
    }
    if (slot.pc) {
      try { slot.pc.onicecandidate = slot.pc.onconnectionstatechange = null; slot.pc.close(); } catch { }
      slot.pc = null;
    }
  }

  _dropSlot(slotIdx) {
    const slot = this.slots[slotIdx];
    if (!slot) return;
    this._closeSlotRtc(slot);
    this.slots[slotIdx] = null;
    if (this.onInput) {
      this.onInput(slotIdx, { throttle: 0, brake: 0, left: 0, right: 0, handbrake: false, turbo: false, lookBack: false });
    }
    this._emitSlots();
  }

  kickSlot(slotIdx) {
    const slot = this.slots[slotIdx];
    if (!slot) return;
    this._sendToSlot(slotIdx, { t: 'kicked' });
    this._dropSlot(slotIdx);
  }

  sendTelemetry(slotIdx, tel) {
    this._sendToSlot(slotIdx, { t: 'tel', d: tel });
  }

  sendHaptic(slotIdx, type) {
    this._sendToSlot(slotIdx, { t: 'hap', h: type });
  }

  broadcastState(stateObj) {
    this._lastStatePayload = stateObj;
    for (let i = 0; i < MAX_SLOTS; i++) {
      if (this.slots[i]) this._sendToSlot(i, { t: 'state', s: stateObj });
    }
  }

  getConnectedCount() {
    let count = 0;
    for (let i = 0; i < MAX_SLOTS; i++) if (this.slots[i]) count++;
    return count;
  }

  _startWatchdog() {
    this._clearWatchdog();
    this._watchdog = setInterval(() => {
      if (!this.active) return;
      const now = performance.now();
      for (let i = 0; i < MAX_SLOTS; i++) {
        const s = this.slots[i];
        if (!s) continue;
        const idle = now - s.lastSeen;
        if (idle > 12000) {
          this._dropSlot(i);
        } else if (idle > 2200 && this.onInput) {
          // Dead-man switch: zero stuck inputs if signal briefly drops
          this.onInput(i, { throttle: 0, brake: 0, left: 0, right: 0, handbrake: false, turbo: false, lookBack: false });
        }
      }
    }, 400);
  }

  _clearWatchdog() {
    if (this._watchdog) {
      clearInterval(this._watchdog);
      this._watchdog = null;
    }
  }

  _emitSlots() {
    if (!this.onSlotsChange) return;
    this.onSlotsChange(
      this.slots.map((s, idx) =>
        s ? { slot: idx, name: s.name, transport: s.transport, rtt: s.rtt } : null
      )
    );
  }

  _setStatus(st) {
    this.status = st;
    if (this.onStatusChange) this.onStatusChange(st, this.code);
  }

  stop() {
    this.active = false;
    this._clearWatchdog();
    for (let i = 0; i < MAX_SLOTS; i++) {
      if (this.slots[i]) {
        this._sendToSlot(i, { t: 'host_closed' });
        this._dropSlot(i);
      }
    }
    if (this.mqtt) {
      this.mqtt.close();
      this.mqtt = null;
    }
    if (this.bc) {
      try { this.bc.close(); } catch { }
      this.bc = null;
    }
    this._setStatus('idle');
  }
}

// =========================================================================
// PS5 Controller Link (Mobile Phone Controller)
// =========================================================================
export class PS5ControllerLink {
  constructor() {
    this.code = '';
    this.cid = randomId('ctrl');
    this.name = 'DRIVER';
    this.preferredSlot = null;
    this.assignedSlot = null;
    this.mqtt = null;
    this.bc = null;
    this.pc = null;
    this.dc = null;
    this.iceQueue = [];
    this.remoteDescSet = false;
    this.transport = 'relay';
    this.rtt = null;
    this.active = false;
    this._helloTimer = null;
    this._pingTimer = null;
    this._lastInputSentAt = 0;
    this._lastDiscreteKey = '';
    this._pendingInputTimer = null;
    this._latestInput = { th: 0, br: 0, st: 0, hb: 0, tb: 0, lb: 0 };
    this._dedupe = new DedupeRing();

    this.onWelcome = null;         // (info) => void
    this.onTelemetry = null;       // (tel) => void
    this.onHaptic = null;          // (type) => void
    this.onState = null;           // (stateObj) => void
    this.onTransportChange = null; // (transport, rtt) => void
    this.onDisconnect = null;      // (reason) => void
  }

  get _topicOut() { return `turborivals/ps5/v1/${this.code}/to-host`; }
  get _topicIn() { return `turborivals/ps5/v1/${this.code}/to-ctrl`; }

  async connect(rawCode, { name = 'DRIVER', preferredSlot = null } = {}) {
    this.disconnect(true);
    const code = normalizeRoomCode(rawCode);
    if (!code || code.length < 4) {
      throw new Error('Enter a valid 4-digit Room Code');
    }
    this.code = code;
    this.name = String(name || 'DRIVER').toUpperCase().slice(0, 14);
    this.preferredSlot = Number.isInteger(preferredSlot) && preferredSlot >= 0 && preferredSlot < MAX_SLOTS ? preferredSlot : null;
    this.active = true;
    this.assignedSlot = null;
    this.transport = 'relay';
    this.rtt = null;

    this._openBroadcastChannel();

    const brokerIdx = brokerIndexForCode(code);
    const client = new MqttWsClient(MQTT_BROKERS[brokerIdx], randomId('trc'));
    this.mqtt = client;
    client.onMessage = (_topic, payload) => this._handleRawMessage(payload, 'relay');
    client.onStatus = (st) => {
      if (!this.active) return;
      if (this.onTransportChange && this.transport === 'relay') {
        this.onTransportChange(st === 'reconnecting' ? 'reconnecting' : 'relay', this.rtt);
      }
    };

    // Attempt broker connect in background while still sending BroadcastChannel hello immediately
    let mqttOk = false;
    try {
      await client.connect(5000);
      if (!this.active) return;
      client.subscribe(this._topicIn);
      mqttOk = true;
    } catch {
      // Allow same-browser BroadcastChannel to still pair even if offline
      if (!this.bc) {
        this.disconnect(true);
        throw new Error('Could not reach signaling server');
      }
    }

    if (!this.active) return;
    await this._performHandshake(mqttOk ? 10000 : 4000);
  }

  _openBroadcastChannel() {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      this.bc = new BroadcastChannel(`trps5-room-${this.code}`);
      this.bc.onmessage = (ev) => {
        if (typeof ev.data === 'string') this._handleRawMessage(ev.data, 'relay');
      };
    } catch { }
  }

  _performHandshake(timeoutMs) {
    return new Promise((resolve, reject) => {
      let done = false;
      const finish = (err, info) => {
        if (done) return;
        done = true;
        clearInterval(this._helloTimer);
        this._helloTimer = null;
        clearTimeout(timeout);
        if (err) reject(err);
        else resolve(info);
      };

      const sendHello = () => {
        if (!this.active) return;
        this._sendSignal({ t: 'hello', name: this.name, pref: this.preferredSlot });
      };

      this._welcomeWaiter = (err, info) => finish(err, info);
      sendHello();
      this._helloTimer = setInterval(sendHello, 1200);

      const timeout = setTimeout(() => {
        finish(new Error('Room not found or Host is not open'));
      }, timeoutMs);
    });
  }

  _sendSignal(msg) {
    const raw = JSON.stringify({ ...msg, from: this.cid, id: randomId('sg') });
    if (this.mqtt && this.mqtt.connected) this.mqtt.publish(this._topicOut, raw);
    if (this.bc) {
      try { this.bc.postMessage(raw); } catch { }
    }
  }

  _sendPacket(msg) {
    const raw = JSON.stringify({ ...msg, from: this.cid });
    if (this.dc && this.dc.readyState === 'open') {
      try {
        this.dc.send(raw);
        return;
      } catch {
        this.transport = 'relay';
        if (this.onTransportChange) this.onTransportChange('relay', this.rtt);
      }
    }
    if (this.mqtt && this.mqtt.connected) this.mqtt.publish(this._topicOut, raw);
    if (this.bc) {
      try { this.bc.postMessage(raw); } catch { }
    }
  }

  _handleRawMessage(raw, via) {
    if (!this.active) return;
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || msg.from === this.cid) return;
    if (msg.to && msg.to !== this.cid) return;
    if (msg.id && this._dedupe.check(msg.id)) return;

    if (msg.t === 'welcome') {
      this.assignedSlot = msg.slot;
      this._startPingLoop();
      if (this._welcomeWaiter) {
        const w = this._welcomeWaiter;
        this._welcomeWaiter = null;
        w(null, { slot: msg.slot, max: msg.max || MAX_SLOTS, name: msg.name, code: msg.code, state: msg.state });
      }
      if (this.onWelcome) this.onWelcome({ slot: msg.slot, max: msg.max || MAX_SLOTS, name: msg.name, code: msg.code, state: msg.state });
      if (this.onTransportChange) this.onTransportChange(this.transport, this.rtt);
    } else if (msg.t === 'full') {
      const cap = msg.max || MAX_SLOTS;
      if (this._welcomeWaiter) {
        const w = this._welcomeWaiter;
        this._welcomeWaiter = null;
        w(new Error(`All ${cap} controller slots (P1–P${cap}) are full`));
      }
      this.disconnect(true);
    } else if (msg.t === 'tel') {
      if (this.onTelemetry) this.onTelemetry(msg.d);
    } else if (msg.t === 'hap') {
      if (this.onHaptic) this.onHaptic(msg.h);
    } else if (msg.t === 'state') {
      if (this.onState) this.onState(msg.s);
    } else if (msg.t === 'pong') {
      if (Number.isFinite(msg.ts)) {
        this.rtt = Math.max(1, Math.round(performance.now() - msg.ts));
      }
      if (via === 'p2p' || msg.tr === 'p2p') {
        this.transport = 'p2p';
      }
      if (this.onTransportChange) this.onTransportChange(this.transport, this.rtt);
    } else if (msg.t === 'rtc_offer') {
      this._handleRtcOffer(msg.sdp);
    } else if (msg.t === 'rtc_ice') {
      this._handleRtcIce(msg.cand);
    } else if (msg.t === 'kicked') {
      const cb = this.onDisconnect;
      this.disconnect(true);
      if (cb) cb('Disconnected by Host');
    } else if (msg.t === 'host_closed') {
      const cb = this.onDisconnect;
      this.disconnect(true);
      if (cb) cb('Host closed the session');
    }
  }

  async _handleRtcOffer(sdp) {
    if (typeof RTCPeerConnection === 'undefined' || !sdp) return;
    this._closeRtc();
    let pc;
    try {
      pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    } catch {
      return;
    }
    this.pc = pc;
    this.remoteDescSet = false;
    this.iceQueue = [];

    pc.ondatachannel = (ev) => {
      const dc = ev.channel;
      this.dc = dc;
      dc.onopen = () => {
        if (!this.active) return;
        this.transport = 'p2p';
        if (this.onTransportChange) this.onTransportChange('p2p', this.rtt);
      };
      dc.onmessage = (m) => {
        if (typeof m.data === 'string') this._handleRawMessage(m.data, 'p2p');
      };
      dc.onclose = () => {
        this.transport = 'relay';
        if (this.onTransportChange) this.onTransportChange('relay', this.rtt);
      };
    };

    const fallbackToRelay = () => {
      if (this.dc) {
        try { this.dc.onopen = this.dc.onmessage = this.dc.onclose = null; this.dc.close(); } catch {}
        this.dc = null;
      }
      if (this.transport !== 'relay') {
        this.transport = 'relay';
        if (this.onTransportChange) this.onTransportChange('relay', this.rtt);
      }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected' || pc.connectionState === 'closed') {
        fallbackToRelay();
      }
    };
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'closed') {
        fallbackToRelay();
      }
    };
    pc.onicecandidate = (ev) => {
      if (ev.candidate && this.active) {
        this._sendSignal({ t: 'rtc_ice', cand: ev.candidate });
      }
    };

    try {
      await pc.setRemoteDescription(sdp);
      this.remoteDescSet = true;
      for (const c of this.iceQueue.splice(0)) {
        try { await pc.addIceCandidate(c); } catch { }
      }
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this._sendSignal({ t: 'rtc_answer', sdp: pc.localDescription });
    } catch { }
  }

  async _handleRtcIce(cand) {
    if (!this.pc || !cand) return;
    if (!this.remoteDescSet) {
      this.iceQueue.push(cand);
      return;
    }
    try { await this.pc.addIceCandidate(cand); } catch { }
  }

  _closeRtc() {
    if (this.dc) {
      try { this.dc.onopen = this.dc.onmessage = this.dc.onclose = null; this.dc.close(); } catch { }
      this.dc = null;
    }
    if (this.pc) {
      try { this.pc.ondatachannel = this.pc.onicecandidate = null; this.pc.close(); } catch { }
      this.pc = null;
    }
  }

  _startPingLoop() {
    if (this._pingTimer) clearInterval(this._pingTimer);
    this._pingTimer = setInterval(() => {
      if (!this.active) return;
      this._sendPacket({ t: 'ping', ts: performance.now(), rtt: this.rtt });
      // Also send 2Hz idle heartbeat so Host watchdog stays happy
      const now = performance.now();
      if (now - this._lastInputSentAt > 480) {
        this._flushInput();
      }
    }, 1000);
  }

  sendInput(state) {
    this._latestInput = {
      th: +Number(state.throttle || 0).toFixed(2),
      br: +Number(state.brake || 0).toFixed(2),
      st: +Number(state.steer || 0).toFixed(2),
      hb: state.handbrake ? 1 : 0,
      tb: state.turbo ? 1 : 0,
      lb: state.lookBack ? 1 : 0,
    };

    const discreteKey = `${this._latestInput.hb}${this._latestInput.tb}${this._latestInput.lb}${this._latestInput.th > 0 ? 1 : 0}${this._latestInput.br > 0 ? 1 : 0}`;
    const now = performance.now();
    const minInterval = this.transport === 'p2p' ? 16 : 30; // 60Hz P2P, ~33Hz WSS relay

    if (discreteKey !== this._lastDiscreteKey || now - this._lastInputSentAt >= minInterval) {
      this._lastDiscreteKey = discreteKey;
      this._flushInput();
    } else if (!this._pendingInputTimer) {
      this._pendingInputTimer = setTimeout(() => {
        this._pendingInputTimer = null;
        this._flushInput();
      }, Math.max(8, minInterval - (now - this._lastInputSentAt)));
    }
  }

  _flushInput() {
    if (this._pendingInputTimer) {
      clearTimeout(this._pendingInputTimer);
      this._pendingInputTimer = null;
    }
    if (!this.active || this.assignedSlot === null) return;
    this._lastInputSentAt = performance.now();
    this._sendPacket({ t: 'in', ...this._latestInput });
  }

  sendAction(action, payload = null) {
    if (!this.active || this.assignedSlot === null) return;
    this._sendPacket({ t: 'act', a: action, p: payload, id: randomId('ac') });
  }

  disconnect(silent = false) {
    const wasActive = this.active;
    if (wasActive && !silent && this.assignedSlot !== null) {
      try { this._sendPacket({ t: 'bye' }); } catch { }
    }
    this.active = false;
    this.assignedSlot = null;
    this._welcomeWaiter = null;
    if (this._helloTimer) { clearInterval(this._helloTimer); this._helloTimer = null; }
    if (this._pingTimer) { clearInterval(this._pingTimer); this._pingTimer = null; }
    if (this._pendingInputTimer) { clearTimeout(this._pendingInputTimer); this._pendingInputTimer = null; }
    this._closeRtc();
    if (this.mqtt) { this.mqtt.close(); this.mqtt = null; }
    if (this.bc) { try { this.bc.close(); } catch { } this.bc = null; }
  }
}
