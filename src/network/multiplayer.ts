import Peer, { DataConnection } from 'peerjs';
import { NetPacket, PlayerRole } from '../types';

const WSS_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];

const CHUNK_THRESHOLD = 20000; // 20 KB safe for all WebRTC SCTP & WSS brokers

interface ChunkEnvelope {
  __chunked: true;
  transferId: string;
  index: number;
  total: number;
  data: string;
}

function encodeRemainingLength(len: number): number[] {
  const bytes: number[] = [];
  let x = len;
  do {
    let encoded = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) encoded |= 128;
    bytes.push(encoded);
  } while (x > 0);
  return bytes;
}

function decodeRemainingLength(buf: Uint8Array, offset: number): { value: number; bytesUsed: number } | null {
  let multiplier = 1;
  let value = 0;
  let bytesUsed = 0;
  while (true) {
    if (offset + bytesUsed >= buf.length) return null;
    const encoded = buf[offset + bytesUsed];
    value += (encoded & 127) * multiplier;
    bytesUsed++;
    if ((encoded & 128) === 0) break;
    multiplier *= 128;
    if (bytesUsed > 4) return null;
  }
  return { value, bytesUsed };
}

/**
 * Lightweight, zero-dependency browser MQTT 3.1.1 over WebSocket client.
 * Guarantees NAT/5G traversal on static hosts (like GitHub Pages) with zero Node polyfills.
 */
class BrowserMqttRelay {
  private ws: WebSocket | null = null;
  private topic: string;
  private clientId: string;
  private onMessage: (raw: string) => void;
  private onStatusChange: (connected: boolean) => void;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private destroyed = false;
  private brokerIdx = 0;
  private connected = false;
  private rxBuffer: Uint8Array = new Uint8Array(0);
  private encoder = new TextEncoder();
  private decoder = new TextDecoder();

  constructor(
    topic: string,
    onMessage: (raw: string) => void,
    onStatusChange: (connected: boolean) => void
  ) {
    this.topic = topic;
    this.clientId = 'ustwo_' + Math.random().toString(36).slice(2, 11);
    this.onMessage = onMessage;
    this.onStatusChange = onStatusChange;
    this.connect();
  }

  public isConnected(): boolean {
    return this.connected;
  }

  private connect() {
    if (this.destroyed) return;
    const url = WSS_BROKERS[this.brokerIdx % WSS_BROKERS.length];
    try {
      const ws = new WebSocket(url, 'mqtt');
      ws.binaryType = 'arraybuffer';
      this.ws = ws;

      ws.onopen = () => {
        if (this.destroyed) {
          ws.close();
          return;
        }
        this.rxBuffer = new Uint8Array(0);
        this.sendConnectPacket();
      };

      ws.onmessage = (ev) => {
        if (ev.data instanceof ArrayBuffer) {
          this.handleBytes(new Uint8Array(ev.data));
        }
      };

      ws.onerror = () => {
        // handled in onclose
      };

      ws.onclose = () => {
        this.cleanupTimers();
        if (this.connected) {
          this.connected = false;
          this.onStatusChange(false);
        }
        if (!this.destroyed) {
          this.brokerIdx++;
          this.reconnectTimer = window.setTimeout(() => this.connect(), 1800);
        }
      };
    } catch {
      if (!this.destroyed) {
        this.brokerIdx++;
        this.reconnectTimer = window.setTimeout(() => this.connect(), 2200);
      }
    }
  }

  private sendConnectPacket() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const proto = this.encoder.encode('MQTT');
    const cid = this.encoder.encode(this.clientId);
    const varHeader = [
      0x00, proto.length, ...proto,
      0x04, // MQTT 3.1.1
      0x02, // Clean session
      0x00, 0x2d, // Keepalive 45s
    ];
    const payload = [cid.length >> 8, cid.length & 0xff, ...cid];
    const rem = varHeader.length + payload.length;
    const pkt = new Uint8Array([0x10, ...encodeRemainingLength(rem), ...varHeader, ...payload]);
    this.ws.send(pkt);
  }

  private sendSubscribe() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const tBytes = this.encoder.encode(this.topic);
    const body = [
      0x00, 0x01, // Packet ID 1
      tBytes.length >> 8, tBytes.length & 0xff, ...tBytes,
      0x00, // QoS 0
    ];
    const pkt = new Uint8Array([0x82, ...encodeRemainingLength(body.length), ...body]);
    this.ws.send(pkt);
  }

  public publish(message: string): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.connected) return false;
    const tBytes = this.encoder.encode(this.topic);
    const mBytes = this.encoder.encode(message);
    const remLen = 2 + tBytes.length + mBytes.length;
    const remBytes = encodeRemainingLength(remLen);
    const pkt = new Uint8Array(1 + remBytes.length + remLen);
    let offset = 0;
    pkt[offset++] = 0x30; // PUBLISH QoS 0
    for (const b of remBytes) pkt[offset++] = b;
    pkt[offset++] = tBytes.length >> 8;
    pkt[offset++] = tBytes.length & 0xff;
    pkt.set(tBytes, offset);
    offset += tBytes.length;
    pkt.set(mBytes, offset);
    try {
      this.ws.send(pkt);
      return true;
    } catch {
      return false;
    }
  }

  private handleBytes(incoming: Uint8Array) {
    const merged = new Uint8Array(this.rxBuffer.length + incoming.length);
    merged.set(this.rxBuffer, 0);
    merged.set(incoming, this.rxBuffer.length);
    this.rxBuffer = merged;

    while (this.rxBuffer.length >= 2) {
      const type = this.rxBuffer[0] >> 4;
      const flags = this.rxBuffer[0] & 0x0f;
      const decoded = decodeRemainingLength(this.rxBuffer, 1);
      if (!decoded) break;
      const totalPacketLen = 1 + decoded.bytesUsed + decoded.value;
      if (this.rxBuffer.length < totalPacketLen) break;

      const bodyStart = 1 + decoded.bytesUsed;
      const body = this.rxBuffer.subarray(bodyStart, totalPacketLen);
      this.rxBuffer = this.rxBuffer.slice(totalPacketLen);

      if (type === 2) {
        // CONNACK
        if (body[1] === 0) {
          this.connected = true;
          this.sendSubscribe();
          this.onStatusChange(true);
          this.cleanupTimers();
          this.pingTimer = window.setInterval(() => {
            if (this.ws && this.ws.readyState === WebSocket.OPEN) {
              this.ws.send(new Uint8Array([0xc0, 0x00]));
            }
          }, 25000);
        }
      } else if (type === 3) {
        // PUBLISH
        const topicLen = (body[0] << 8) | body[1];
        let payloadOffset = 2 + topicLen;
        const qos = (flags >> 1) & 0x03;
        if (qos > 0) payloadOffset += 2;
        const rawPayload = this.decoder.decode(body.subarray(payloadOffset));
        this.onMessage(rawPayload);
      }
    }
  }

  private cleanupTimers() {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  public destroy() {
    this.destroyed = true;
    this.cleanupTimers();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}

export interface TransportDiagnostics {
  partnerConnected: boolean;
  mode: 'Local Tab' | 'P2P Direct' | 'Cloud Relay' | 'Waiting...';
  rttMs: number | null;
}

export class RoomNetwork {
  public readonly roomCode: string;
  public readonly role: PlayerRole;

  private bc: BroadcastChannel | null = null;
  private peer: Peer | null = null;
  private peerConn: DataConnection | null = null;
  private mqtt: BrowserMqttRelay | null = null;

  private seenIds: Set<string> = new Set();
  private seenQueue: string[] = [];
  private chunkBuffers: Map<string, { parts: string[]; received: number; total: number }> = new Map();

  private onPacketCb: (pkt: NetPacket) => void;
  private onDiagCb: (diag: TransportDiagnostics) => void;

  private lastPartnerSeenAt = 0;
  private lastLocalTransport = false;
  private p2pOpen = false;
  private mqttOpen = false;
  private rttMs: number | null = null;
  private heartbeatTimer: number | null = null;
  private peerRetryTimer: number | null = null;
  private destroyed = false;

  constructor(
    roomCode: string,
    role: PlayerRole,
    onPacket: (pkt: NetPacket) => void,
    onDiagnostics: (diag: TransportDiagnostics) => void
  ) {
    this.roomCode = roomCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
    this.role = role;
    this.onPacketCb = onPacket;
    this.onDiagCb = onDiagnostics;

    this.initBroadcastChannel();
    this.initMqttRelay();
    this.initPeerJs();

    this.heartbeatTimer = window.setInterval(() => {
      this.send('PING', { sentAt: Date.now() }, { highFrequency: true });
      this.emitDiagnostics();
    }, 2500);
  }

  private initBroadcastChannel() {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      this.bc = new BroadcastChannel(`ustwo_bc_v2_${this.roomCode}`);
      this.bc.onmessage = (ev) => {
        if (typeof ev.data === 'string') {
          this.lastLocalTransport = true;
          this.handleRawFrame(ev.data);
        }
      };
    } catch {
      this.bc = null;
    }
  }

  private initMqttRelay() {
    const topic = `ustwo-arcade-v2/room/${this.roomCode}`;
    this.mqtt = new BrowserMqttRelay(
      topic,
      (raw) => this.handleRawFrame(raw),
      (connected) => {
        this.mqttOpen = connected;
        if (connected) {
          this.send('PING', { sentAt: Date.now() }, { highFrequency: true });
        }
        this.emitDiagnostics();
      }
    );
  }

  private initPeerJs() {
    if (this.destroyed) return;
    const hostPeerId = `ustwo-v2-${this.roomCode.toLowerCase()}-host`;
    const myPeerId =
      this.role === 'host'
        ? hostPeerId
        : `ustwo-v2-${this.roomCode.toLowerCase()}-guest-${Math.random().toString(36).slice(2, 6)}`;

    try {
      const peer = new Peer(myPeerId, {
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
          ],
        },
      });
      this.peer = peer;

      peer.on('open', () => {
        if (this.role === 'guest') {
          this.connectGuestToHost(hostPeerId);
        }
      });

      peer.on('connection', (conn) => {
        this.setupDataConnection(conn);
      });

      peer.on('error', () => {
        if (this.role === 'guest' && !this.p2pOpen && !this.destroyed) {
          this.scheduleGuestRetry(hostPeerId);
        }
      });
    } catch {
      // PeerJS fallback handled automatically by MQTT relay
    }
  }

  private connectGuestToHost(hostPeerId: string) {
    if (!this.peer || this.destroyed || this.p2pOpen) return;
    try {
      const conn = this.peer.connect(hostPeerId, { reliable: true });
      this.setupDataConnection(conn);
    } catch {
      this.scheduleGuestRetry(hostPeerId);
    }
  }

  private scheduleGuestRetry(hostPeerId: string) {
    if (this.peerRetryTimer !== null || this.destroyed) return;
    this.peerRetryTimer = window.setTimeout(() => {
      this.peerRetryTimer = null;
      if (!this.p2pOpen && !this.destroyed) {
        this.connectGuestToHost(hostPeerId);
      }
    }, 3500);
  }

  private setupDataConnection(conn: DataConnection) {
    this.peerConn = conn;
    conn.on('open', () => {
      this.p2pOpen = true;
      this.send('PING', { sentAt: Date.now() }, { highFrequency: true });
      this.emitDiagnostics();
    });
    conn.on('data', (data) => {
      if (typeof data === 'string') {
        this.handleRawFrame(data);
      }
    });
    conn.on('close', () => {
      this.p2pOpen = false;
      this.emitDiagnostics();
      if (this.role === 'guest' && !this.destroyed) {
        this.scheduleGuestRetry(`ustwo-v2-${this.roomCode.toLowerCase()}-host`);
      }
    });
    conn.on('error', () => {
      this.p2pOpen = false;
      this.emitDiagnostics();
    });
  }

  public send(
    type: NetPacket['type'],
    payload: any,
    opts?: { highFrequency?: boolean }
  ) {
    if (this.destroyed) return;
    const pkt: NetPacket = {
      id: `${this.role}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      sender: this.role,
      type,
      payload,
      ts: Date.now(),
    };
    this.rememberId(pkt.id);

    const serialized = JSON.stringify(pkt);
    if (serialized.length <= CHUNK_THRESHOLD) {
      this.transmitFrame(serialized, opts?.highFrequency ?? false);
    } else {
      const transferId = pkt.id;
      const total = Math.ceil(serialized.length / CHUNK_THRESHOLD);
      for (let i = 0; i < total; i++) {
        const chunk: ChunkEnvelope = {
          __chunked: true,
          transferId,
          index: i,
          total,
          data: serialized.slice(i * CHUNK_THRESHOLD, (i + 1) * CHUNK_THRESHOLD),
        };
        this.transmitFrame(JSON.stringify(chunk), false);
      }
    }
  }

  private transmitFrame(frame: string, highFrequency: boolean) {
    // 1. BroadcastChannel (instant local tabs)
    if (this.bc) {
      try {
        this.bc.postMessage(frame);
      } catch {
        // ignore
      }
    }

    // 2. PeerJS WebRTC DataChannel
    let sentOverP2P = false;
    if (this.p2pOpen && this.peerConn && this.peerConn.open) {
      try {
        this.peerConn.send(frame);
        sentOverP2P = true;
      } catch {
        sentOverP2P = false;
      }
    }

    // 3. MQTT WSS Relay:
    // For critical state packets, send over MQTT as well for 100% delivery guarantee (deduped on receiver).
    // For high-frequency packets (60fps cursors), only send over MQTT if P2P/local isn't active yet!
    if (this.mqtt && this.mqttOpen) {
      if (!highFrequency || (!sentOverP2P && !this.lastLocalTransport)) {
        this.mqtt.publish(frame);
      }
    }
  }

  private handleRawFrame(raw: string) {
    let parsed: any;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }

    if (parsed && parsed.__chunked) {
      const env = parsed as ChunkEnvelope;
      let entry = this.chunkBuffers.get(env.transferId);
      if (!entry) {
        entry = { parts: new Array(env.total).fill(''), received: 0, total: env.total };
        this.chunkBuffers.set(env.transferId, entry);
      }
      if (!entry.parts[env.index]) {
        entry.parts[env.index] = env.data;
        entry.received++;
      }
      if (entry.received === entry.total) {
        const full = entry.parts.join('');
        this.chunkBuffers.delete(env.transferId);
        this.handleRawFrame(full);
      }
      return;
    }

    const pkt = parsed as NetPacket;
    if (!pkt || !pkt.id || pkt.sender === this.role) return;
    if (this.seenIds.has(pkt.id)) return;
    this.rememberId(pkt.id);

    this.lastPartnerSeenAt = Date.now();

    if (pkt.type === 'PING') {
      this.send('PONG', { sentAt: pkt.payload?.sentAt }, { highFrequency: true });
      this.emitDiagnostics();
      return;
    }

    if (pkt.type === 'PONG') {
      if (typeof pkt.payload?.sentAt === 'number') {
        this.rttMs = Math.max(1, Date.now() - pkt.payload.sentAt);
      }
      this.emitDiagnostics();
      return;
    }

    this.emitDiagnostics();
    this.onPacketCb(pkt);
  }

  private rememberId(id: string) {
    this.seenIds.add(id);
    this.seenQueue.push(id);
    if (this.seenQueue.length > 800) {
      const oldest = this.seenQueue.shift();
      if (oldest) this.seenIds.delete(oldest);
    }
  }

  private emitDiagnostics() {
    const partnerConnected = Date.now() - this.lastPartnerSeenAt < 9000;
    let mode: TransportDiagnostics['mode'] = 'Waiting...';
    if (partnerConnected) {
      if (this.lastLocalTransport && (this.rttMs === null || this.rttMs < 8)) {
        mode = 'Local Tab';
      } else if (this.p2pOpen) {
        mode = 'P2P Direct';
      } else if (this.mqttOpen) {
        mode = 'Cloud Relay';
      } else {
        mode = 'Local Tab';
      }
    }
    this.onDiagCb({
      partnerConnected,
      mode,
      rttMs: partnerConnected ? this.rttMs : null,
    });
  }

  public destroy() {
    this.destroyed = true;
    if (this.heartbeatTimer !== null) clearInterval(this.heartbeatTimer);
    if (this.peerRetryTimer !== null) clearTimeout(this.peerRetryTimer);
    if (this.bc) {
      try {
        this.bc.close();
      } catch {
        // ignore
      }
    }
    if (this.peerConn) {
      try {
        this.peerConn.close();
      } catch {
        // ignore
      }
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
    }
    if (this.mqtt) {
      this.mqtt.destroy();
    }
  }
}
