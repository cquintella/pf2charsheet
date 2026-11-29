import React from 'react';
import type { ClassItem, FeatItem, FeatSelectionRecord, LevelProgressionData } from '../types/pf2e';
import type { TranslateFn } from '../i18n/Translator';
import { fetchFeatById } from '../services/api';
import { cleanDescriptionHtml, cleanSnippetText } from '../utils/formatters';
import { ActionSymbol } from './ActionSymbol';

interface Props {
  selectedClass: ClassItem | null;
  levels: Record<number, LevelProgressionData>;
  grants: { level: number; feat: FeatSelectionRecord }[];
  level: number;
  t: TranslateFn;
}
interface State { entries: FeatItem[]; loading: boolean; failed: boolean; }

export class CombatActivities extends React.Component<Props, State> {
  state: State = { entries: [], loading: true, failed: false };
  private request: number = 0;

  private ids(props: Props): string[] {
    const ids = new Set<string>();
    for (const [level, data] of Object.entries(props.levels)) {
      if (Number(level) <= props.level) for (const feat of Object.values(data.feats || {})) ids.add(feat.featId);
    }
    for (const grant of props.grants) if (grant.level <= props.level) ids.add(grant.feat.featId);
    try {
      const system: { items?: Record<string, { level?: number; uuid?: string }> } = JSON.parse(props.selectedClass?.system_json || '{}');
      for (const item of Object.values(system.items || {})) {
        if (item.uuid && typeof item.level === 'number' && item.level <= props.level) ids.add(item.uuid.slice(item.uuid.lastIndexOf('.') + 1));
      }
    } catch { /* Selected feats remain available when class metadata cannot be read. */ }
    return [...ids].filter(Boolean).sort();
  }

  componentDidMount(): void { void this.load(); }
  componentWillUnmount(): void { this.request++; }
  componentDidUpdate(previous: Props): void {
    if (this.ids(previous).join(',') !== this.ids(this.props).join(',')) void this.load();
  }

  private async load(): Promise<void> {
    const request = ++this.request;
    this.setState({ loading: true, failed: false, entries: [] });
    const seen = new Set<string>();
    const entries: FeatItem[] = [];
    let pending = this.ids(this.props);
    let failed = false;
    // Follow explicit, unconditional grants only; ordinary references are not acquired actions.
    while (pending.length && seen.size < 500) {
      const batch = [...new Set(pending)].filter(id => !seen.has(id));
      batch.forEach(id => seen.add(id));
      pending = [];
      const results = await Promise.allSettled(batch.map(id => fetchFeatById(id)));
      if (request !== this.request) return;
      for (const result of results) {
        if (result.status === 'rejected') { failed = true; continue; }
        const feat = result.value;
        if (!feat?.id) { failed = true; continue; }
        if (['action', 'free', 'reaction'].includes(feat.action_type)) entries.push(feat);
        for (const match of feat.description.matchAll(/\bYou gain (?:the )?@UUID\[Compendium\.pf2e\.(?:feats-srd|actionspf2e|classfeatures)\.Item\.([^\]]+)\]/gi)) pending.push(match[1]);
        try {
          const system: { rules?: { key?: string; uuid?: string; predicate?: unknown[] }[] } = JSON.parse(feat.system_json || '{}');
          for (const rule of system.rules || []) {
            if (rule.key === 'GrantItem' && !rule.predicate?.length && rule.uuid?.match(/^Compendium\.pf2e\.(feats-srd|actionspf2e|classfeatures)\.Item\.[a-zA-Z0-9]+$/)) pending.push(rule.uuid.slice(rule.uuid.lastIndexOf('.') + 1));
          }
        } catch { /* A readable description can still be shown. */ }
      }
    }
    if (request === this.request) this.setState({ loading: false, failed: failed || pending.length > 0, entries: entries.sort((a, b) => a.name.localeCompare(b.name)) });
  }

  private table(reactions: boolean): React.ReactNode {
    const { t, level } = this.props;
    const entries = this.state.entries.filter(feat => reactions ? feat.action_type !== 'action' : feat.action_type === 'action');
    return <section className="min-w-0 rounded-xl border border-border-strong bg-inset p-3">
      <h3 className="font-bold text-text-primary mb-3">{t(reactions ? 'combat.freeReactions' : 'combat.activities')}</h3>
      <div className="overflow-x-auto"><table className="w-full text-sm text-left">
        <thead><tr className="text-xs text-text-secondary border-b border-border-strong">
          <th scope="col" className="p-2">{t('combat.actionName')}</th>
          {!reactions && <th scope="col" className="p-2">{t('combat.actionCost')}</th>}
          <th scope="col" className="p-2">{t('common.traits')}</th>
          {reactions && <th scope="col" className="p-2">{t('combat.trigger')}</th>}
          <th scope="col" className="p-2">{t('combat.effects')}</th>
        </tr></thead>
        <tbody>{entries.map(feat => {
          const trigger = feat.description.match(/<p[^>]*>\s*<(?:strong|b)>Trigger\s*:?<\/(?:strong|b)>\s*([\s\S]*?)<\/p>/i);
          const effects = trigger ? feat.description.replace(trigger[0], '') : feat.description;
          let traits: string[] = [];
          try { const parsed: unknown = JSON.parse(feat.traits || '[]'); if (Array.isArray(parsed)) traits = parsed.filter((value): value is string => typeof value === 'string'); } catch { /* No usable traits. */ }
          return <tr key={feat.id} className="border-b border-border-subtle align-top">
            <th scope="row" className="p-2 text-text-primary font-semibold">{reactions && <span title={t(feat.action_type === 'free' ? 'combat.freeAction' : 'combat.reaction')} aria-label={t(feat.action_type === 'free' ? 'combat.freeAction' : 'combat.reaction')}><ActionSymbol kind={feat.action_type === 'free' ? 'free' : 'reaction'} /> </span>}{feat.name}</th>
            {!reactions && <td className="p-2 whitespace-nowrap">{['1','2','3'].includes(feat.actions) ? <span aria-label={t('combat.actionCount', { count: feat.actions })}><ActionSymbol kind={feat.actions === '1' ? 'one' : feat.actions === '2' ? 'two' : 'three'} /></span> : feat.actions || '—'}</td>}
            <td className="p-2 text-xs text-text-secondary">{traits.join(', ') || '—'}</td>
            {reactions && <td className="p-2 text-text-secondary">{trigger ? cleanSnippetText(trigger[1], { actorLevel: level }) : '—'}</td>}
            <td className="p-2"><div className="pf-prose text-text-secondary min-w-40" dangerouslySetInnerHTML={{ __html: cleanDescriptionHtml(effects, { actorLevel: level }) }} /></td>
          </tr>;
        })}{!entries.length && <tr><td colSpan={4} className="p-3 text-text-muted">{t('combat.noActivities')}</td></tr>}</tbody>
      </table></div>
    </section>;
  }

  render(): React.ReactNode {
    const { t } = this.props;
    return <div className="space-y-2">
      {this.state.loading && <p role="status" className="text-sm text-text-secondary">{t('common.loading')}</p>}
      {this.state.failed && <p role="alert" className="text-sm text-status-warn">{t('combat.activitiesError')}</p>}
      {!this.state.loading && <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">{this.table(false)}{this.table(true)}</div>}
    </div>;
  }
}
