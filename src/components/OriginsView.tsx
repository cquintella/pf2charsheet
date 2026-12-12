import React, { useEffect, useState } from 'react';
import type { OriginKind, OriginRecord } from '../domain/Origin';
import { origins } from '../services/origins';
import { useI18n } from '../i18n/I18nContext';
import { OriginEditor } from './OriginEditor';
import { ConfirmDialog } from './ConfirmDialog';

export const OriginsView: React.FC = () => {
  const { t } = useI18n();
  const [kind, setKind] = useState<OriginKind>('ancestry');
  const [rows, setRows] = useState<OriginRecord[]>([]);
  const [ancestries, setAncestries] = useState<OriginRecord[]>([]);
  const [search, setSearch] = useState<string>('');
  const [revision, setRevision] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<boolean>(false);
  const [editor, setEditor] = useState<{ record?: OriginRecord } | null>(null);
  const [removing, setRemoving] = useState<OriginRecord | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  useEffect(() => {
    let active: boolean = true;
    setLoading(true); setError(false);
    void Promise.all([origins.list(kind), origins.list('ancestry')]).then(([records, ancestryRecords]) => {
      if (active) { setRows(records); setAncestries(ancestryRecords); }
    }).catch(() => { if (active) setError(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [kind, revision]);
  const remove = async (): Promise<void> => {
    if (!removing || busy) return;
    setBusy(true);
    try { await origins.remove(kind,removing.id); setRemoving(null); setRevision(value => value+1); }
    catch { setError(true); } finally { setBusy(false); }
  };
  return <section className="space-y-4 text-text-primary">
    <h2 className="text-2xl font-bold">{t('origins.title')}</h2>
    <p className="text-text-secondary">{t('origins.hint')}</p>
    <div className="flex flex-wrap gap-3">
      <label>{t('origins.kind')}<select className="block bg-surface border rounded p-2" value={kind} onChange={event => setKind(event.target.value as OriginKind)}>{(['ancestry','heritage','background'] as const).map(value => <option key={value} value={value}>{t(`origins.${value}`)}</option>)}</select></label>
      <label className="flex-1">{t('common.search')}<input data-shortcut-search className="block w-full bg-surface border rounded p-2" value={search} onChange={event => setSearch(event.target.value)} /></label>
      <button disabled={loading} onClick={() => setEditor({})} className="bg-accent text-accent-contrast px-4 py-2 rounded self-end">{t('origins.new')}</button>
    </div>
    {error && <p role="alert" className="text-status-danger">{t('origins.error')} <button onClick={() => setRevision(value => value+1)}>{t('origins.retry')}</button></p>}
    {loading ? <p role="status">{t('common.loading')}</p> : <ul className="divide-y divide-border-subtle">{rows.filter(row => row.name.toLowerCase().includes(search.toLowerCase())).map(row => <li key={row.id} className="py-3 flex gap-3 items-center">
      <div className="flex-1"><strong>{row.name}</strong><p className="text-sm text-text-secondary">{row.source}{row.customized ? ` · ${t('origins.customized')}` : ''}</p></div>
      <button onClick={() => setEditor({record:row})}>{t('origins.edit')}</button>
      <button className="text-status-danger" onClick={() => setRemoving(row)}>{t('common.remove')}</button>
    </li>)}</ul>}
    {editor && <OriginEditor key={editor.record?.id || 'new'} kind={kind} record={editor.record} ancestries={ancestries} onClose={() => setEditor(null)} onSaved={() => { setEditor(null); setRevision(value => value+1); }} />}
    {removing && <ConfirmDialog title={t('common.remove')} message={t('origins.removeHint',{name:removing.name})} confirmLabel={t(busy ? 'common.saving' : 'common.remove')} variant="danger" onCancel={() => { if (!busy) setRemoving(null); }} onConfirm={() => { void remove(); }} />}
  </section>;
};
