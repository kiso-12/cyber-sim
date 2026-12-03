import { useEffect, useState } from 'react';
import { dnsIp, clientIp, relayIp, recipient, outcomes, type Run } from '../simulation/phase2/model';
import { DeviceIcon } from './Network';

export function PhaseTwoTrace({ run, onPlayback, label }: { run: Run; onPlayback: () => void; label?: string }) {
  const packets = run.packets.filter(packet => packet.section === 'dns');
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      if (index >= packets.length - 1) setPlaying(false);
      else setIndex(index + 1);
    }, 1050);
    return () => window.clearTimeout(timer);
  }, [playing, index, packets.length]);

  const current = packets[index];
  const response = current?.source === dnsIp;
  return <section className="card phase-trace" aria-label="通信の経路">
    <div className="panel-heading"><h2>配送結果</h2><strong className={run.outcome === 'delivered' ? 'status success' : 'status refused'}>{label ?? outcomes[run.outcome]}</strong></div>
    <p>宛先は <strong>{recipient}</strong>{run.host && <>。選んだMXは <strong>{run.host}</strong>（優先度 {run.mxPriority}）</>}{run.ip && <>。接続先は <strong>{run.ip}</strong></>}。</p>
    <div className="trace-dns">
      <TraceNode kind="mail" name="送信用サーバ" ip={relayIp} />
      <div className="trace-transfer" aria-live="polite">
        <p>{current ? response ? '← 応答' : '問い合わせ →' : 'DNS未到達'}</p>
        <div className={`trace-track ${response ? 'reverse' : ''}`}>
          {current && <span key={index} className={playing ? 'moving' : 'stationary'} />}
        </div>
        {current && <small>{index + 1} / {packets.length}　{current.content}</small>}
      </div>
      <TraceNode kind="dns" name="仮想DNS" ip={dnsIp} />
    </div>
    {packets.length > 0 && <>
      <div className="actions"><button className="secondary" onClick={() => { setIndex(0); setPlaying(true); onPlayback(); }}>DNSをアニメーションで再生</button>
        <button className="secondary" disabled={!playing} onClick={() => setPlaying(false)}>停止</button>
        <button className="quiet" onClick={() => { setPlaying(false); setIndex((index + 1) % packets.length); }}>次の問い合わせ・応答</button></div>
      <ol className="dns-sequence">{packets.map((packet, i) => <li key={i}>{packet.content}</li>)}</ol>
    </>}
    <div className="trace-route">
      <TraceNode kind="client" name="メールクライアント" ip={clientIp} />
      <HopLabel run={run} section="submission" />
      <TraceNode kind="mail" name="送信用サーバ" ip={relayIp} />
      <HopLabel run={run} section="delivery" />
      <TraceNode kind="mail" name="宛先サーバ" ip={run.ip ?? '未確定'} />
    </div>
    <p className="muted">区間ラベルはその区間のメールデータに対する保護を示します。</p>
  </section>;
}

function TraceNode({ kind, name, ip }: { kind: string; name: string; ip: string }) {
  return <div className="trace-node"><DeviceIcon kind={kind} /><strong>{name}</strong><small>{ip}</small></div>;
}

function HopLabel({ run, section }: { run: Run; section: 'submission' | 'delivery' }) {
  const status = run.hops.find(hop => hop.section === section)?.status;
  const label = status === 'secure' ? 'TLSで保護' : status === 'clear' ? '平文' : status === 'failed' ? '接続失敗' : '未到達';
  return <div className="hop"><span aria-hidden="true">→</span><strong className={`status ${status === 'secure' ? 'success' : status === 'failed' ? 'refused' : 'neutral'}`}>{label}</strong></div>;
}
