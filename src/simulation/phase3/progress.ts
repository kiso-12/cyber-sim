import type { Lab } from '../phase2/session';

export function authEvidence(lab: Lab) {
  const spf = lab.auth.filter(test => test.task === 'spf' && test.observed);
  const normal = spf.some(({ run }) => run.sample === 'normal' && run.spf?.status === 'pass');
  const different = spf.some(({ run }) => run.sample !== 'normal' && ['fail', 'softfail'].includes(run.spf?.status ?? ''));
  const dkim = lab.auth.filter(test => test.task === 'dkim' && test.observed);
  const signed = dkim.some(({ run }) => run.change === 'none' && run.dkim?.status === 'pass');
  const subject = dkim.some(({ run }) => run.change === 'subject' && run.signature?.h.includes('Subject') && run.dkim?.reason.includes('ヘッダー'));
  const body = dkim.some(({ run }) => run.change === 'body' && run.dkim?.reason.includes('bh'));
  const tests = lab.auth.filter(test => test.task === 'dmarc');
  const incident = tests.find(test => test.observed && test.run.sample === 'secondary' &&
    test.run.dmarc?.status === 'fail' && test.run.dmarc.policy === 'none' && test.run.dmarc.rua);
  const monitorAt = incident && lab.reportsViewed.find(at => at >= incident.at);
  const monitor = Boolean(monitorAt);
  const healthy = incident && monitorAt && tests.find(test => test.id > incident.id && test.at >= monitorAt && test.observed &&
    test.run.sample === 'secondary' && test.run.dmarc?.policy === 'none' && test.run.dmarc.status === 'pass');
  const quarantineId = healthy ? tests.find(test => test.id > healthy.id && test.observed &&
    test.run.sample === 'outsider' && test.run.dmarc?.disposition === 'quarantine')?.id : undefined;
  const quarantine = quarantineId !== undefined;
  const repaired = quarantineId !== undefined && tests.some(test => test.id > quarantineId && test.observed &&
    test.run.sample === 'secondary' && test.run.dmarc?.policy === 'reject' && test.run.dmarc.status === 'pass');
  const rejected = quarantineId !== undefined && tests.some(test => test.id > quarantineId && test.observed &&
    test.run.sample === 'outsider' && test.run.dmarc?.disposition === 'reject');
  return {
    normal, different, signed, subject, body, monitor, healthy: Boolean(healthy), quarantine, repaired, rejected,
    spf: normal && different, dkim: signed && subject && body, dmarc: monitor && quarantine && repaired && rejected,
  };
}

export function aggregate(lab: Lab) {
  const groups = new Map<string, { rua: string; name: string; ip: string; spf: string; dkim: string; status: string; policy: string; disposition: string; count: number }>();
  for (const { run } of lab.auth) {
    if (!run.dmarc?.rua) continue;
    const row = {
      rua: run.dmarc.rua, name: run.domain, ip: run.ip,
      spf: `${run.spf?.status} / ${run.dmarc.spfAligned ? '整合' : '不整合'}`,
      dkim: `${run.dkim?.status} / ${run.dmarc.dkimAligned ? '整合' : '不整合'}`,
      status: run.dmarc.status, policy: run.dmarc.policy ?? '', disposition: run.dmarc.disposition, count: 0,
    };
    const key = JSON.stringify(row);
    const group = groups.get(key) ?? row;
    group.count += 1;
    groups.set(key, group);
  }
  return [...groups.values()];
}
