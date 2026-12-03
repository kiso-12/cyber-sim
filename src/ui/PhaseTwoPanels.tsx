import { useState } from 'react';
import type { FormEvent } from 'react';
import { zone, modeLabels, type DnsRecord, type Mode, type Run, type Settings } from '../simulation/phase2/model';
import type { Lab } from '../simulation/phase2/session';

export function DnsPanel({ lab, onSave, onDelete, onRestore, suggested }: {
  lab: Lab; onSave: (record: DnsRecord) => boolean; onDelete: (id: number) => void; onRestore: () => void; suggested?: Omit<DnsRecord, 'id'>;
}) {
  const [draft, setDraft] = useState<DnsRecord>();
  const [deleting, setDeleting] = useState<number>();
  function submit(event: FormEvent) {
    event.preventDefault();
    if (draft && onSave(draft)) setDraft(undefined);
  }
  return <section className="card">
    <div className="panel-heading"><div><p className="eyebrow">仮想権威DNS</p><h2>ゾーン {zone}</h2></div>
      <button className="secondary" onClick={() => setDraft({ type: 'A', name: '', ttl: 300, value: '', priority: 10, ...suggested, id: lab.nextRecordId })}>レコードを追加</button></div>
    <p className="muted">MXは小さい優先度の配送先から選び、Aはホスト名をIPv4アドレスに結び付けます。TTLは秒で記録します。キャッシュは再現しません。</p>
    <div className="table-scroll"><table>
      <thead><tr><th>種類</th><th>名前</th><th>値</th><th>優先度</th><th>TTL（秒）</th><th>操作</th></tr></thead>
      <tbody>{lab.records.map(record => <tr key={record.id}>
        <td>{record.type}</td><td>{record.name}</td><td>{record.value}</td><td>{record.type === 'MX' ? record.priority : '—'}</td><td>{record.ttl}</td>
        <td><button className="quiet" aria-label={`${record.type} ${record.value} を編集`} onClick={() => { setDraft(record); setDeleting(undefined); }}>編集</button>
          {deleting === record.id ? <><button className="danger" onClick={() => { onDelete(record.id); if (draft?.id === record.id) setDraft(undefined); setDeleting(undefined); }}>削除を確定</button>
            <button className="quiet" onClick={() => setDeleting(undefined)}>取消</button></> :
            <button className="quiet" aria-label={`${record.type} ${record.value} を削除`} onClick={() => setDeleting(record.id)}>削除</button>}</td>
      </tr>)}</tbody>
    </table></div>
    {!lab.records.length && <p>レコードがありません。</p>}
    {draft && <form className="phase-form" onSubmit={submit}>
      <h3>{lab.records.some(record => record.id === draft.id) ? 'レコードを編集' : 'レコードを追加'}</h3>
      <div className="phase-fields">
        <label>種類<select value={draft.type} onChange={event => setDraft({ ...draft, type: event.target.value as DnsRecord['type'] })}>
          {['A', 'MX', 'TXT'].map(type => <option key={type}>{type}</option>)}</select></label>
        <label>名前<input placeholder="@ またはゾーン内の名前" value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} required /></label>
        <label>値<input value={draft.value} onChange={event => setDraft({ ...draft, value: event.target.value })} required /></label>
        {draft.type === 'MX' && <label>MX優先度<input type="number" min={0} max={65535} required value={Number.isNaN(draft.priority) ? '' : draft.priority}
          onChange={event => setDraft({ ...draft, priority: event.target.valueAsNumber })} /></label>}
        <label>TTL（秒）<input type="number" min={0} max={2147483647} required value={Number.isNaN(draft.ttl) ? '' : draft.ttl}
          onChange={event => setDraft({ ...draft, ttl: event.target.valueAsNumber })} /></label>
      </div>
      <div className="actions"><button className="primary">レコードを保存</button><button type="button" className="secondary" onClick={() => setDraft(undefined)}>取り消す</button></div>
    </form>}
    <div className="actions"><button className="secondary" onClick={() => { onRestore(); setDraft(undefined); setDeleting(undefined); }}>DNSゾーンを初期状態に戻す</button></div>
    <p className="muted">ゾーンだけ復元します。変更履歴と過去の通信結果は保持します。</p>
  </section>;
}

export function TransportPanel({ settings, onSave }: { settings: Settings; onSave: (settings: Settings) => void }) {
  const [draft, setDraft] = useState(settings);
  return <section className="card">
    <h2>メールの接続設定</h2>
    <form className="phase-form" onSubmit={event => { event.preventDefault(); onSave(draft); }}>
      <h3>クライアントから送信用サーバへ</h3>
      <div className="phase-fields">
        <label>送信方式<select value={draft.mode} onChange={event => setDraft({ ...draft, mode: event.target.value as Mode })}>
          {Object.entries(modeLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label>送信先ポート<input type="number" min={1} max={65535} required value={Number.isNaN(draft.port) ? '' : draft.port}
          onChange={event => setDraft({ ...draft, port: event.target.valueAsNumber })} /></label>
      </div>
      <h3>送信用サーバから宛先サーバへ</h3>
      <label className="outbound-field">配送区間のTLS設定（ポート25）<select value={draft.outbound}
        onChange={event => setDraft({ ...draft, outbound: event.target.value as Settings['outbound'] })}>
        <option value="plain">平文で配送</option><option value="starttls">STARTTLSを必須にする</option>
      </select></label>
      <div className="actions"><button className="primary">接続設定を保存</button></div>
    </form>
    <details className="phase-help"><summary>ポートと通信方式の用語集</summary>
      <p>一般的には25はサーバ間の配送、465は接続直後にTLSを行う送信受付、587はメールクライアントの送信受付です。STARTTLSは平文のSMTP接続からTLSに切り替えます。番号だけで暗号化状態は決まりません。</p>
      <p>教材の仮想待受では、25は平文とSTARTTLS、465は接続直後のTLS、587はSTARTTLSを受け付けます。25でのクライアント接続は比較用です。表5はUサービスとインターネットの間を扱い、ポート番号は指定していません。</p>
    </details>
  </section>;
}

const sectionLabels = { submission: 'クライアント → 送信用サーバ', delivery: '送信用サーバ → 宛先', dns: '名前解決' };

export function CapturePanel({ run, onObserve }: { run?: Run; onObserve: (packetIndex: number) => void }) {
  const [section, setSection] = useState('all');
  const [selected, setSelected] = useState<number>();
  const packet = selected === undefined ? undefined : run?.packets[selected];
  return <section className="card">
    <div className="panel-heading"><div><p className="eyebrow">シミュレーションから生成</p><h2>仮想パケット観察</h2></div>
      <label>表示区間<select value={section} onChange={event => { setSection(event.target.value); setSelected(undefined); }}>
        <option value="all">すべて</option>
        {Object.entries(sectionLabels).map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label></div>
    <p className="muted">送信後、観察する行の「詳細」を開きます。暗号化されても、両端のIPアドレスやポートは観測できます。</p>
    {!run ? <p>まだ通信がありません。テストメールを送信してください。</p> : <>
      <div className="table-scroll capture-table"><table>
        <thead><tr><th>時刻</th><th>送信元IP / ポート</th><th>宛先IP / ポート</th><th>プロトコル</th><th>観測内容</th><th>暗号化状態</th><th>操作</th></tr></thead>
        <tbody>{run.packets.map((entry, index) => (section === 'all' || section === entry.section) && <tr key={index} className={selected === index ? 'selected-packet' : ''}>
          <td>{new Date(entry.time).toLocaleTimeString('ja-JP', { hour12: false })}.{entry.time.slice(20, 23)}</td>
          <td>{entry.source}:{entry.fromPort}</td><td>{entry.destination}:{entry.toPort}</td><td>{entry.protocol}</td>
          <td>{entry.content}</td><td>{entry.encrypted ? 'TLS保護' : '暗号化なし'}</td>
          <td><button className="quiet" aria-label={`パケット ${index + 1} の詳細`} onClick={() => {
            setSelected(index);
            onObserve(index);
          }}>詳細</button></td>
        </tr>)}</tbody>
      </table></div>
      {packet && <aside className="notice" aria-live="polite"><h3>パケット {selected! + 1} の詳細</h3>
        <p>{sectionLabels[packet.section]} · {packet.source}:{packet.fromPort} → {packet.destination}:{packet.toPort}</p>
        <p>{packet.content}</p><p>{packet.detail}</p></aside>}
    </>}
  </section>;
}
