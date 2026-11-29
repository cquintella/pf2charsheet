import React from 'react';
import { useI18n } from '../i18n/I18nContext';
import { fetchPortraitPlugin } from '../services/api';

type Translate = ReturnType<typeof useI18n>['t'];
interface Props { t: Translate; onInstalled?: () => void; }
interface State { busy: boolean; version: string; status: 'idle' | 'success' | 'error'; }

export class PortraitPluginInstaller extends React.Component<Props, State> {
  state: State = { busy: false, version: '', status: 'idle' };
  private mounted: boolean = false;

  componentDidMount(): void {
    this.mounted = true;
    void fetchPortraitPlugin().then(plugin => {
      if (this.mounted) this.setState({ version: plugin.version || '' });
    }).catch(() => { if (this.mounted) this.setState({ status: 'error' }); });
  }

  componentWillUnmount(): void { this.mounted = false; }

  private async install(file: File): Promise<void> {
    this.setState({ busy: true, status: 'idle' });
    try {
      if (!file.name.toLowerCase().endsWith('.zip') || file.size > 512 * 1024 * 1024) throw new Error('Invalid ZIP');
      const response = await fetch('/api/portraitdb/install', { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: file });
      if (!response.ok) throw new Error('Installation failed');
      const result: { version: string } = await response.json();
      if (this.mounted) this.setState({ version: result.version, status: 'success' });
      this.props.onInstalled?.();
    } catch { if (this.mounted) this.setState({ status: 'error' }); }
    finally { if (this.mounted) this.setState({ busy: false }); }
  }

  render(): React.ReactNode {
    const { t } = this.props;
    return <div className="border-t border-border-strong pt-4 space-y-2">
      <h3 className="font-semibold text-white">{t('portraitPlugin.title')}</h3>
      <p className="text-xs text-text-secondary">{t('portraitPlugin.hint')}</p>
      {this.state.version && <p className="text-sm">{t('portraitPlugin.version', { version: this.state.version })}</p>}
      <label className="block text-sm text-text-primary">{t('portraitPlugin.install')}
        <input type="file" accept=".zip,application/zip" disabled={this.state.busy} className="block mt-2 w-full text-sm" onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void this.install(file);
        }} />
      </label>
      {this.state.busy && <p role="status">{t('portraitPlugin.installing')}</p>}
      {this.state.status !== 'idle' && <p role={this.state.status === 'error' ? 'alert' : 'status'} className={this.state.status === 'error' ? 'text-status-danger' : 'text-status-success'}>{t(this.state.status === 'error' ? 'portraitPlugin.error' : 'portraitPlugin.success')}</p>}
    </div>;
  }
}
