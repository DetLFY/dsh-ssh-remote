window.__ModuleLoader__.load({
  id: '@local/dsh-ssh-remote',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'sshRemote';
    const API = '/plugins/ssh-remote/api';

    const EN = {
      title: 'SSH Remote',
      subtitle: 'Connect to a remote workspace over SSH',
      hosts: 'Hosts',
      addHost: 'Add host',
      mount: 'Mount as workspace',
      mounting: 'Mounting…',
      mountHint: 'Open the current remote folder as a workspace. Its files, searches, and shell commands run on the remote host.',
      mounted: 'Mounted as a workspace.',
      unmounted: 'Workspace hidden. Its sessions are archived and return when you mount the same folder again.',
      mounts: 'Mounted workspaces',
      noMounts: 'No remote workspaces mounted.',
      open: 'Open',
      openUnavailable: 'Workspace navigation is unavailable in this client.',
      unmount: 'Unmount',
      confirmUnmount: 'Confirm unmount',
      editHost: 'Edit host',
      refresh: 'Refresh',
      emptyHosts: 'No SSH hosts yet',
      emptyHostsHint: 'Add a host to browse and edit its files, run commands, and let the agent work there.',
      noSelection: 'Select a host',
      noSelectionHint: 'Choose an SSH host on the left, or add a new one.',
      connect: 'Connect',
      connecting: 'Connecting…',
      disconnect: 'Disconnect',
      idle: 'Idle',
      connectingStatus: 'Connecting',
      connected: 'Connected',
      disconnectedStatus: 'Disconnected',
      errorStatus: 'Error',
      files: 'Files',
      command: 'Command',
      path: 'Remote path',
      go: 'Go',
      up: 'Up',
      run: 'Run',
      clear: 'Clear',
      save: 'Save',
      saving: 'Saving…',
      close: 'Close',
      saved: 'File saved.',
      remove: 'Remove',
      confirmRemove: 'Confirm remove',
      name: 'Name',
      address: 'Host or IP',
      user: 'User',
      port: 'Port',
      identityFile: 'Identity file',
      remoteRoot: 'Remote root',
      cancel: 'Cancel',
      saveHost: 'Save host',
      hostSaved: 'Host saved.',
      sessionOnly: 'Saved in memory for this session only; the host store could not be written.',
      loading: 'Loading…',
      retry: 'Retry',
      emptyDir: 'This directory is empty.',
      truncated: 'File is larger than 1 MiB and was truncated; editing is disabled.',
      readOnly: 'read only',
      commandPlaceholder: 'Run a command on this host, for example: ls -la',
      commandHint: 'Commands run in the remote login shell.',
      removeHint: 'Removes this saved host.',
      configHost: 'Declared in cordis.patch.yml',
      configHostHint: 'Edit or remove this host in the plugin configuration.',
      directory: 'Directory',
      fileType: 'File',
      linkType: 'Link',
      status: 'Status',
      home: 'Home',
      notConnectedHint: 'The connection opens automatically when you browse or run a command. BatchMode is on: keys or ssh-agent only.',
      filesTab: 'Files',
      commandTab: 'Command',
      noEntries: 'Nothing to show.',
      formRequired: 'Host or IP is required.',
      exit: 'exit',
      updated: 'Updated',
      dirty: 'unsaved',
    };

    const ZH = {
      title: 'SSH 远程',
      subtitle: '通过 SSH 连接远程工作区',
      hosts: '主机',
      addHost: '添加主机',
      mount: '挂载为工作区',
      mounting: '挂载中…',
      mountHint: '把当前远程目录挂载为工作区。文件、搜索和命令都会在远程主机上执行。',
      mounted: '已挂载为工作区。',
      unmounted: '工作区已隐藏。会话已归档，重新挂载同一目录后会恢复。',
      mounts: '已挂载的工作区',
      noMounts: '还没有挂载远程工作区。',
      open: '打开',
      openUnavailable: '当前客户端无法打开工作区。',
      unmount: '卸载',
      confirmUnmount: '确认卸载',
      editHost: '编辑主机',
      refresh: '刷新',
      emptyHosts: '还没有 SSH 主机',
      emptyHostsHint: '添加一台主机，即可浏览和编辑远程文件、执行命令，并让智能体在其中工作。',
      noSelection: '选择一台主机',
      noSelectionHint: '在左侧选择 SSH 主机，或添加一台新的。',
      connect: '连接',
      connecting: '正在连接…',
      disconnect: '断开',
      idle: '未连接',
      connectingStatus: '连接中',
      connected: '已连接',
      disconnectedStatus: '已断开',
      errorStatus: '错误',
      files: '文件',
      command: '命令',
      path: '远程路径',
      go: '前往',
      up: '上级',
      run: '执行',
      clear: '清空',
      save: '保存',
      saving: '保存中…',
      close: '关闭',
      saved: '文件已保存。',
      remove: '移除',
      confirmRemove: '确认移除',
      name: '名称',
      address: '主机或 IP',
      user: '用户',
      port: '端口',
      identityFile: '私钥文件',
      remoteRoot: '远程根目录',
      cancel: '取消',
      saveHost: '保存主机',
      hostSaved: '主机已保存。',
      sessionOnly: '仅在本次会话的内存中有效；无法写入主机存储文件。',
      loading: '加载中…',
      retry: '重试',
      emptyDir: '这个目录是空的。',
      truncated: '文件超过 1 MiB，已被截断，因此无法编辑。',
      readOnly: '只读',
      commandPlaceholder: '在该主机上执行命令，例如：ls -la',
      commandHint: '命令会在远程登录 shell 中执行。',
      removeHint: '移除这台已保存的主机。',
      configHost: '已在 cordis.patch.yml 中声明',
      configHostHint: '请在插件配置中修改或移除这台主机。',
      directory: '目录',
      fileType: '文件',
      linkType: '链接',
      status: '状态',
      home: '主目录',
      notConnectedHint: '浏览文件或执行命令时会自动建立连接。BatchMode 已开启：仅支持密钥或 ssh-agent。',
      filesTab: '文件',
      commandTab: '命令',
      noEntries: '暂无内容。',
      formRequired: '主机或 IP 为必填项。',
      exit: '退出码',
      updated: '已更新',
      dirty: '未保存',
    };

    const CSS = `
.dsh-ssh-root {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  overflow: hidden;
}
.dsh-ssh-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 22px 14px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.dsh-ssh-title { font-size: 16px; font-weight: 600; letter-spacing: 0.01em; }
.dsh-ssh-sub { margin-top: 3px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.dsh-ssh-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
.dsh-ssh-body { display: flex; flex: 1; min-height: 0; }
.dsh-ssh-hosts {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 232px;
  flex: 0 0 232px;
  padding: 12px;
  border-right: 1px solid var(--dsw-alias-border-l1);
  overflow: auto;
}
.dsh-ssh-section-label {
  padding: 3px 6px 7px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--dsw-alias-label-secondary);
}
.dsh-ssh-host {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 8px 9px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.dsh-ssh-host:hover { background: var(--dsw-alias-bg-layer-1); }
.dsh-ssh-host[data-active="true"] {
  background: var(--dsw-alias-bg-layer-2);
  border-color: var(--dsw-alias-border-l1);
}
.dsh-ssh-host-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.dsh-ssh-host-name { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-ssh-host-target {
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-ssh-mount {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 8px 9px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 7px;
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-ssh-mount-head { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.dsh-ssh-mount-title { display: flex; align-items: center; gap: 6px; min-width: 0; }
.dsh-ssh-mount-actions { display: flex; gap: 4px; flex-wrap: wrap; }
.dsh-ssh-mount-actions .dsh-ssh-btn { padding: 2px 7px; font-size: 11px; line-height: 16px; }
.dsh-ssh-dot {
  width: 7px;
  height: 7px;
  flex: 0 0 7px;
  border-radius: 50%;
  background: var(--dsw-alias-state-idle-primary);
}
.dsh-ssh-dot[data-status="connected"] { background: var(--dsw-alias-state-success-primary); }
.dsh-ssh-dot[data-status="connecting"] { background: var(--dsw-alias-state-warn-primary); }
.dsh-ssh-dot[data-status="error"] { background: var(--dsw-alias-state-error-primary); }
.dsh-ssh-dot[data-status="disconnected"] {
  background: transparent;
  box-shadow: inset 0 0 0 1px var(--dsw-alias-label-secondary);
}
.dsh-ssh-main {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 16px 22px 22px;
  overflow: auto;
}
.dsh-ssh-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 40px 24px;
  text-align: center;
}
.dsh-ssh-empty-title { font-size: 14px; font-weight: 600; }
.dsh-ssh-empty-hint { max-width: 380px; font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-secondary); }
.dsh-ssh-main-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding-bottom: 14px;
  flex-wrap: wrap;
}
.dsh-ssh-host-title { font-size: 15px; font-weight: 600; }
.dsh-ssh-host-sub { margin-top: 3px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.dsh-ssh-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 999px;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}
.dsh-ssh-pill[data-status="connected"] { color: var(--dsw-alias-state-success-primary); }
.dsh-ssh-pill[data-status="error"] { color: var(--dsw-alias-state-error-primary); }
.dsh-ssh-pill[data-status="connecting"] { color: var(--dsw-alias-state-warn-primary); }
.dsh-ssh-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 5px 11px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  cursor: pointer;
}
.dsh-ssh-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.dsh-ssh-btn:disabled { opacity: 0.5; cursor: default; }
.dsh-ssh-btn.primary {
  background: var(--dsw-alias-brand-primary);
  border-color: transparent;
  color: var(--dsw-alias-bg-base);
  font-weight: 600;
}
.dsh-ssh-btn.primary:hover:not(:disabled) { filter: brightness(1.06); }
.dsh-ssh-btn.quiet { background: transparent; border-color: transparent; color: var(--dsw-alias-label-secondary); }
.dsh-ssh-btn.quiet:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }
.dsh-ssh-btn.danger { color: var(--dsw-alias-state-error-primary); }
.dsh-ssh-pathbar { display: flex; align-items: center; gap: 8px; }
.dsh-ssh-input {
  box-sizing: border-box;
  min-width: 0;
  width: 100%;
  padding: 6px 9px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
}
.dsh-ssh-input:focus { outline: none; border-color: var(--dsw-alias-brand-primary); }
.dsh-ssh-input::placeholder { color: var(--dsw-alias-label-secondary); opacity: 0.75; }
.dsh-ssh-tabs {
  display: flex;
  align-items: center;
  gap: 2px;
  margin: 16px 0 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.dsh-ssh-tab {
  appearance: none;
  padding: 7px 11px;
  border: none;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  margin-bottom: -1px;
}
.dsh-ssh-tab[data-active="true"] { color: var(--dsw-alias-label-primary); border-bottom-color: var(--dsw-alias-brand-primary); }
.dsh-ssh-tab:hover { color: var(--dsw-alias-label-primary); }
.dsh-ssh-list { display: flex; flex-direction: column; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; overflow: hidden; }
.dsh-ssh-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 7px 10px;
  border: none;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.dsh-ssh-row:last-child { border-bottom: none; }
.dsh-ssh-row:hover { background: var(--dsw-alias-bg-layer-1); }
.dsh-ssh-row-kind {
  width: 18px;
  flex: 0 0 18px;
  text-align: center;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}
.dsh-ssh-row-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-ssh-row-meta { flex: 0 0 auto; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.dsh-ssh-note { font-size: 12px; color: var(--dsw-alias-label-secondary); line-height: 1.55; }
.dsh-ssh-error {
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-state-error-primary);
  border-radius: 7px;
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.dsh-ssh-card {
  margin-top: 14px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  overflow: hidden;
}
.dsh-ssh-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
}
.dsh-ssh-card-path {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
}
.dsh-ssh-editor {
  display: block;
  box-sizing: border-box;
  width: 100%;
  min-height: 300px;
  padding: 12px;
  border: none;
  border-radius: 0;
  resize: vertical;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  line-height: 1.55;
  tab-size: 2;
}
.dsh-ssh-editor:focus { outline: none; }
.dsh-ssh-output {
  margin: 0;
  padding: 10px 12px;
  max-height: 280px;
  overflow: auto;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.dsh-ssh-log { display: flex; flex-direction: column; gap: 10px; margin-bottom: 14px; }
.dsh-ssh-log-entry { border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; overflow: hidden; }
.dsh-ssh-log-command {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 11px;
  background: var(--dsw-alias-bg-layer-1);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
}
.dsh-ssh-log-command-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-ssh-log-exit { flex: 0 0 auto; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.dsh-ssh-log-exit[data-ok="false"] { color: var(--dsw-alias-state-error-primary); }
.dsh-ssh-commandbar { display: flex; align-items: center; gap: 8px; }
.dsh-ssh-notice {
  margin: 0 0 12px;
  padding: 8px 11px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 7px;
  font-size: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.dsh-ssh-notice[data-kind="error"] { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }
.dsh-ssh-notice[data-kind="success"] { border-color: var(--dsw-alias-state-success-primary); color: var(--dsw-alias-state-success-primary); }
.dsh-ssh-notice[data-kind="warn"] { border-color: var(--dsw-alias-state-warn-primary); color: var(--dsw-alias-state-warn-primary); }
.dsh-ssh-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 9px;
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-ssh-form-title { font-size: 14px; font-weight: 600; }
.dsh-ssh-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 12px; }
.dsh-ssh-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.dsh-ssh-field-label { font-size: 11px; font-weight: 600; letter-spacing: 0.03em; color: var(--dsw-alias-label-secondary); }
.dsh-ssh-form-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; }
.dsh-ssh-spinner {
  width: 13px;
  height: 13px;
  border: 2px solid var(--dsw-alias-border-l2);
  border-top-color: var(--dsw-alias-brand-primary);
  border-radius: 50%;
  animation: dsh-ssh-spin 0.8s linear infinite;
}
@keyframes dsh-ssh-spin { to { transform: rotate(360deg); } }
@media (max-width: 760px) {
  .dsh-ssh-hosts { width: 180px; flex-basis: 180px; }
  .dsh-ssh-form-grid { grid-template-columns: minmax(0, 1fr); }
}
`;

    function messageOf(error) {
      if (error && typeof error.message === 'string') return error.message;
      return String(error);
    }

    async function api(method, args) {
      const response = await fetch(API, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ method, args: args === undefined ? {} : args }),
        credentials: 'same-origin',
      });
      let payload;
      try {
        payload = await response.json();
      } catch {
        throw new Error(`SSH Remote request failed (HTTP ${response.status}).`);
      }
      if (payload === null || typeof payload !== 'object') throw new Error('SSH Remote returned an empty response.');
      if (payload.ok !== true) throw new Error(payload.error || 'SSH Remote request failed.');
      return payload.value;
    }

    function formatSize(bytes) {
      if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '';
      if (bytes < 1024) return `${bytes} B`;
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
      return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }

    function joinPath(base, name) {
      const root = typeof base === 'string' && base !== '' ? base : '~';
      if (root === '~') return `~/${name}`;
      if (root === '/') return `/${name}`;
      return `${root.replace(/\/+$/, '')}/${name}`;
    }

    function parentPath(path) {
      const value = typeof path === 'string' ? path.replace(/\/+$/, '') : '';
      if (value === '' || value === '~' || value === '/') return value === '' ? '~' : value;
      if (value.startsWith('~/')) {
        const rest = value.slice(2);
        if (!rest.includes('/')) return '~';
        return `~/${rest.slice(0, rest.lastIndexOf('/'))}`;
      }
      const index = value.lastIndexOf('/');
      if (index <= 0) return '/';
      return value.slice(0, index);
    }

    function useTranslate(ctx) {
      const [, force] = React.useState(0);
      React.useEffect(() => ctx.locale.subscribe(() => force((value) => value + 1)), [ctx]);
      return ctx.locale.bind(NS);
    }

    function statusLabel(t, status) {
      if (status === 'connected') return t('connected');
      if (status === 'connecting') return t('connectingStatus');
      if (status === 'disconnected') return t('disconnectedStatus');
      if (status === 'error') return t('errorStatus');
      return t('idle');
    }

    function StatusPill(props) {
      return h(
        'span',
        { className: 'dsh-ssh-pill', 'data-status': props.status, title: props.title || statusLabel(props.t, props.status) },
        h('span', { className: 'dsh-ssh-dot', 'data-status': props.status }),
        statusLabel(props.t, props.status),
      );
    }

    function PanelIcon(props) {
      const size = typeof props.size === 'number' ? props.size : 18;
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
          focusable: false,
        },
        h('rect', { x: 2.6, y: 4.2, width: 18.8, height: 14.2, rx: 2.6 }),
        h('circle', { cx: 5.7, cy: 7, r: 0.55, fill: 'currentColor', stroke: 'none' }),
        h('circle', { cx: 7.9, cy: 7, r: 0.55, fill: 'currentColor', stroke: 'none', opacity: 0.65 }),
        h('path', { d: 'M6.4 10.6l2.3 1.9-2.3 1.9' }),
        h('path', { d: 'M10.4 14.4h3.2' }),
        h('path', { d: 'M14.4 20.4v-1.2a2.4 2.4 0 0 1 2.4-2.4h0a2.4 2.4 0 0 1 2.4 2.4v1.2' }),
        h('circle', { cx: 16.8, cy: 15, r: 1.3 }),
      );
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, 'en', EN));
        ctx.effect(() => ctx.locale.register(NS, 'zh', ZH));

        function Panel() {
          const t = useTranslate(ctx);
          const [state, setState] = React.useState({ loading: true, hosts: [], workspaces: [], error: null, persist: false });
          const [selectedId, setSelectedId] = React.useState(null);
          const [path, setPath] = React.useState('');
          const [entries, setEntries] = React.useState([]);
          const [listing, setListing] = React.useState(false);
          const [listError, setListError] = React.useState(null);
          const [file, setFile] = React.useState(null);
          const [draft, setDraft] = React.useState('');
          const [saving, setSaving] = React.useState(false);
          const [tab, setTab] = React.useState('files');
          const [command, setCommand] = React.useState('');
          const [log, setLog] = React.useState([]);
          const [busy, setBusy] = React.useState(null);
          const [notice, setNotice] = React.useState(null);
          const [form, setForm] = React.useState(null);
          const [confirmRemove, setConfirmRemove] = React.useState(false);
          const [confirmUnmount, setConfirmUnmount] = React.useState(null);
          const [reloadKey, setReloadKey] = React.useState(0);
          const [pathFor, setPathFor] = React.useState('');
          const retryTimer = React.useRef(null);
          const retryCount = React.useRef(0);

          const selected = state.hosts.find((host) => host.id === selectedId) || null;
          const selectedKey = selected === null ? '' : selected.id;

          const refresh = React.useCallback(async () => {
            try {
              const next = await api('state');
              const hosts = Array.isArray(next.hosts) ? next.hosts : [];
              const workspaces = Array.isArray(next.workspaces) ? next.workspaces : [];
              retryCount.current = 0;
              if (retryTimer.current !== null) {
                clearTimeout(retryTimer.current);
                retryTimer.current = null;
              }
              setState({ loading: false, hosts, workspaces, error: null, persist: next.persist === true });
              setSelectedId((current) => {
                if (current !== null && hosts.some((host) => host.id === current)) return current;
                if (next.defaultHost && hosts.some((host) => host.id === next.defaultHost)) return next.defaultHost;
                return hosts.length > 0 ? hosts[0].id : null;
              });
              return next;
            } catch (error) {
              setState({ loading: false, hosts: [], workspaces: [], error: messageOf(error), persist: false });
              // The Host route can appear a moment after the page boots. Retry a
              // few times so a cold start does not leave the panel stuck on 405.
              if (retryCount.current < 5) {
                retryCount.current += 1;
                if (retryTimer.current !== null) clearTimeout(retryTimer.current);
                retryTimer.current = setTimeout(() => {
                  retryTimer.current = null;
                  void refresh();
                }, 1500);
              }
              return null;
            }
          }, []);

          React.useEffect(
            () => () => {
              if (retryTimer.current !== null) clearTimeout(retryTimer.current);
            },
            [],
          );

          React.useEffect(() => {
            void refresh();
          }, [refresh]);

          React.useEffect(() => {
            if (notice === null) return undefined;
            const timer = setTimeout(() => setNotice(null), 7000);
            return () => clearTimeout(timer);
          }, [notice]);

          React.useEffect(() => {
            setFile(null);
            setDraft('');
            setEntries([]);
            setListError(null);
            setConfirmRemove(false);
            setTab('files');
            setLog([]);
          }, [selectedKey]);

          React.useEffect(() => {
            if (selected === null) {
              setPath('');
              setPathFor('');
              return;
            }
            setPath(selected.remoteRoot || selected.home || '~');
            setPathFor(selected.id);
          }, [selectedKey]);

          React.useEffect(() => {
            if (selected === null || path === '' || pathFor !== selected.id) return undefined;
            let cancelled = false;
            setListing(true);
            setListError(null);
            api('list', { host: selected.id, path })
              .then((value) => {
                if (cancelled) return;
                setEntries(Array.isArray(value.entries) ? value.entries : []);
                // Listing auto-connects an idle host; refresh so the status row
                // reflects the established connection without a manual click.
                if (selected.status !== 'connected') void refresh();
              })
              .catch((error) => {
                if (cancelled) return;
                setEntries([]);
                setListError(messageOf(error));
                if (selected.status !== 'connected') void refresh();
              })
              .finally(() => {
                if (!cancelled) setListing(false);
              });
            return () => {
              cancelled = true;
            };
          }, [selectedKey, path, pathFor, reloadKey, refresh]);

          const connect = async () => {
            if (selected === null) return;
            setBusy('connect');
            setNotice(null);
            try {
              await api('connect', { host: selected.id });
              await refresh();
              setReloadKey((key) => key + 1);
            } catch (error) {
              setNotice({ kind: 'error', text: messageOf(error) });
              await refresh();
            } finally {
              setBusy(null);
            }
          };

          const disconnect = async () => {
            if (selected === null) return;
            setBusy('disconnect');
            setNotice(null);
            try {
              await api('disconnect', { host: selected.id });
              setEntries([]);
              setFile(null);
              setDraft('');
              setListError(null);
              await refresh();
            } catch (error) {
              setNotice({ kind: 'error', text: messageOf(error) });
            } finally {
              setBusy(null);
            }
          };

          const openEntry = async (entry) => {
            if (selected === null) return;
            const nextPath = joinPath(path, entry.name);
            if (entry.type === 'dir') {
              setPath(nextPath);
              setFile(null);
              return;
            }
            setBusy('read');
            setNotice(null);
            try {
              const value = await api('read', { host: selected.id, path: nextPath });
              const text = typeof value.text === 'string' ? value.text : '';
              setFile({
                path: nextPath,
                text,
                original: text,
                totalLines: value.totalLines,
                readOnly: value.truncated === true,
              });
              setDraft(text);
              if (selected.status !== 'connected') void refresh();
            } catch (error) {
              setNotice({ kind: 'error', text: messageOf(error) });
            } finally {
              setBusy(null);
            }
          };

          const saveFile = async () => {
            if (file === null || selected === null || file.readOnly) return;
            setSaving(true);
            setNotice(null);
            try {
              const value = await api('write', { host: selected.id, path: file.path, content: draft });
              setFile({ ...file, text: draft, original: draft, totalLines: draft.split('\n').length });
              setNotice({ kind: 'success', text: t('saved') + (typeof value.bytes === 'number' ? ` (${formatSize(value.bytes)})` : '') });
              if (selected.status !== 'connected') void refresh();
            } catch (error) {
              setNotice({ kind: 'error', text: messageOf(error) });
            } finally {
              setSaving(false);
            }
          };

          const runCommand = async () => {
            if (selected === null || command.trim() === '') return;
            const text = command;
            const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
            setLog((items) => [...items, { id, command: text, stdout: '', stderr: '', exitCode: null, pending: true }]);
            setCommand('');
            setBusy('exec');
            setNotice(null);
            try {
              const value = await api('exec', { host: selected.id, command: text, cwd: path === '' ? undefined : path });
              setLog((items) =>
                items.map((item) =>
                  item.id === id
                    ? {
                        ...item,
                        pending: false,
                        stdout: typeof value.stdout === 'string' ? value.stdout : '',
                        stderr: typeof value.stderr === 'string' ? value.stderr : '',
                        exitCode: typeof value.exitCode === 'number' ? value.exitCode : null,
                        error: value.ok === false && !value.stdout && !value.stderr ? value.summary : undefined,
                      }
                    : item,
                ),
              );
              await refresh();
            } catch (error) {
              setLog((items) => items.map((item) => (item.id === id ? { ...item, pending: false, error: messageOf(error) } : item)));
            } finally {
              setBusy(null);
            }
          };

          const openAddForm = () => {
            setConfirmRemove(false);
            setForm({
              mode: 'add',
              fields: { name: '', host: '', user: '', port: '', identityFile: '', remoteRoot: '' },
            });
          };

          const openEditForm = () => {
            if (selected === null) return;
            setConfirmRemove(false);
            setForm({
              mode: 'edit',
              fields: {
                id: selected.id,
                name: selected.name || '',
                host: selected.host || '',
                user: selected.user || '',
                port: selected.port === undefined ? '' : String(selected.port),
                identityFile: selected.identityFile || '',
                remoteRoot: selected.remoteRoot || '',
              },
            });
          };

          const submitForm = async (event) => {
            event.preventDefault();
            if (form === null) return;
            const fields = form.fields;
            if (String(fields.host || '').trim() === '') {
              setNotice({ kind: 'error', text: t('formRequired') });
              return;
            }
            setBusy('save');
            setNotice(null);
            try {
              const value = await api('host.save', { host: fields });
              setForm(null);
              await refresh();
              if (value && value.host && value.host.id) setSelectedId(value.host.id);
              setReloadKey((key) => key + 1);
              if (value && value.persisted === true) {
                setNotice({ kind: 'success', text: t('hostSaved') });
              } else {
                setNotice({ kind: 'warn', text: (value && value.warning ? `${value.warning} ` : '') + t('sessionOnly') });
              }
            } catch (error) {
              setNotice({ kind: 'error', text: messageOf(error) });
            } finally {
              setBusy(null);
            }
          };

          const removeHost = async () => {
            if (selected === null) return;
            if (!confirmRemove) {
              setConfirmRemove(true);
              return;
            }
            setConfirmRemove(false);
            setBusy('remove');
            setNotice(null);
            try {
              await api('host.remove', { id: selected.id });
              await refresh();
            } catch (error) {
              setNotice({ kind: 'error', text: messageOf(error) });
            } finally {
              setBusy(null);
            }
          };

          const mountCurrent = async () => {
            if (selected === null || path.trim() === '') return;
            setBusy('mount');
            setNotice(null);
            try {
              const value = await api('workspace.mount', { host: selected.id, path });
              await refresh();
              setNotice({ kind: 'success', text: t('mounted') });
              const uiWorkspace = ctx.get('uiWorkspace');
              if (uiWorkspace !== undefined && uiWorkspace !== null && value && value.workspace && typeof uiWorkspace.openWorkspace === 'function') {
                await uiWorkspace.openWorkspace(value.workspace.id);
              }
            } catch (error) {
              setNotice({ kind: 'error', text: messageOf(error) });
            } finally {
              setBusy(null);
            }
          };

          const openMount = async (mount) => {
            const uiWorkspace = ctx.get('uiWorkspace');
            if (uiWorkspace === undefined || uiWorkspace === null || typeof uiWorkspace.openWorkspace !== 'function') {
              setNotice({ kind: 'error', text: t('openUnavailable') });
              return;
            }
            try {
              await uiWorkspace.openWorkspace(mount.workspaceId);
            } catch (error) {
              setNotice({ kind: 'error', text: messageOf(error) });
            }
          };

          const unmount = async (mount) => {
            if (confirmUnmount !== mount.id) {
              setConfirmUnmount(mount.id);
              return;
            }
            setConfirmUnmount(null);
            setBusy('unmount');
            setNotice(null);
            try {
              const value = await api('workspace.unmount', { id: mount.id });
              await refresh();
              setNotice({
                kind: 'success',
                text: `${t('unmounted')}${typeof value?.archived === 'number' && value.archived > 0 ? ` (${value.archived})` : ''}`,
              });
            } catch (error) {
              setNotice({ kind: 'error', text: messageOf(error) });
            } finally {
              setBusy(null);
            }
          };

          const updateField = (key, value) => {
            setForm((current) =>
              current === null ? current : { ...current, fields: { ...current.fields, [key]: value } },
            );
          };

          const field = (label, input) =>
            h(
              'label',
              { className: 'dsh-ssh-field' },
              h('span', { className: 'dsh-ssh-field-label' }, label),
              input,
            );

          const textInput = (key, options = {}) =>
            h('input', {
              className: 'dsh-ssh-input',
              value: form === null ? '' : form.fields[key] || '',
              placeholder: options.placeholder || '',
              type: options.type || 'text',
              spellCheck: false,
              autoComplete: 'off',
              onChange: (event) => updateField(key, event.target.value),
            });

          const noticeView =
            notice === null
              ? null
              : h('div', { className: 'dsh-ssh-notice', 'data-kind': notice.kind }, notice.text);

          const formView =
            form === null
              ? null
              : h(
                  'form',
                  { className: 'dsh-ssh-form', onSubmit: submitForm },
                  h('div', { className: 'dsh-ssh-form-title' }, form.mode === 'edit' ? t('editHost') : t('addHost')),
                  h(
                    'div',
                    { className: 'dsh-ssh-form-grid' },
                    field(t('name'), textInput('name', { placeholder: 'devbox' })),
                    field(t('address'), textInput('host', { placeholder: '10.0.0.5' })),
                    field(t('user'), textInput('user', { placeholder: 'alice' })),
                    field(t('port'), textInput('port', { placeholder: '22', type: 'number' })),
                    field(t('identityFile'), textInput('identityFile', { placeholder: '~/.ssh/id_ed25519' })),
                    field(t('remoteRoot'), textInput('remoteRoot', { placeholder: '/home/alice/project' })),
                  ),
                  h(
                    'div',
                    { className: 'dsh-ssh-form-actions' },
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'dsh-ssh-btn quiet',
                        onClick: () => setForm(null),
                        disabled: busy !== null,
                      },
                      t('cancel'),
                    ),
                    h('button', { type: 'submit', className: 'dsh-ssh-btn primary', disabled: busy !== null }, t('saveHost')),
                  ),
                );

          const hostListView =
            state.loading === true
              ? h('div', { className: 'dsh-ssh-note' }, t('loading'))
              : state.hosts.length === 0
                ? h(
                    'div',
                    { className: 'dsh-ssh-empty' },
                    h('div', { className: 'dsh-ssh-empty-title' }, t('emptyHosts')),
                    h('div', { className: 'dsh-ssh-empty-hint' }, t('emptyHostsHint')),
                    h(
                      'button',
                      { type: 'button', className: 'dsh-ssh-btn primary', onClick: openAddForm },
                      t('addHost'),
                    ),
                  )
                : h(
                    'div',
                    null,
                    state.hosts.map((host) =>
                      h(
                        'button',
                        {
                          key: host.id,
                          type: 'button',
                          className: 'dsh-ssh-host',
                          'data-active': host.id === selectedId ? 'true' : 'false',
                          onClick: () => {
                            setSelectedId(host.id);
                            setConfirmRemove(false);
                          },
                        },
                        h('span', { className: 'dsh-ssh-dot', 'data-status': host.status }),
                        h(
                          'span',
                          { className: 'dsh-ssh-host-text' },
                          h('span', { className: 'dsh-ssh-host-name' }, host.name),
                          h('span', { className: 'dsh-ssh-host-target' }, host.target),
                        ),
                      ),
                    ),
                  );

          const filesView = (() => {
            if (listing === true && entries.length === 0) {
              return h(
                'div',
                { className: 'dsh-ssh-note' },
                h('span', { className: 'dsh-ssh-spinner', style: { display: 'inline-block', verticalAlign: '-2px', marginRight: 8 } }),
                t('loading'),
              );
            }
            if (listError !== null) {
              return h(
                'div',
                null,
                h('div', { className: 'dsh-ssh-error' }, listError),
                h(
                  'div',
                  { style: { marginTop: 10 } },
                  h(
                    'button',
                    { type: 'button', className: 'dsh-ssh-btn', onClick: () => setReloadKey((key) => key + 1) },
                    t('retry'),
                  ),
                ),
              );
            }
            const rows = [];
            if (path !== '/' && path !== '~') {
              rows.push(
                h(
                  'button',
                  {
                    key: '..',
                    type: 'button',
                    className: 'dsh-ssh-row',
                    onClick: () => {
                      setPath(parentPath(path));
                      setFile(null);
                    },
                  },
                  h('span', { className: 'dsh-ssh-row-kind' }, '↑'),
                  h('span', { className: 'dsh-ssh-row-name' }, '..'),
                  h('span', { className: 'dsh-ssh-row-meta' }, t('up')),
                ),
              );
            }
            for (const entry of entries) {
              rows.push(
                h(
                  'button',
                  {
                    key: `${entry.type}:${entry.name}`,
                    type: 'button',
                    className: 'dsh-ssh-row',
                    title: entry.name,
                    onClick: () => void openEntry(entry),
                  },
                  h(
                    'span',
                    { className: 'dsh-ssh-row-kind' },
                    entry.type === 'dir' ? '▸' : entry.type === 'link' ? '↗' : '·',
                  ),
                  h('span', { className: 'dsh-ssh-row-name' }, entry.name),
                  h(
                    'span',
                    { className: 'dsh-ssh-row-meta' },
                    entry.type === 'dir' ? t('directory') : entry.type === 'link' ? t('linkType') : formatSize(entry.size),
                  ),
                ),
              );
            }
            if (rows.length === 0) {
              return h('div', { className: 'dsh-ssh-note' }, t('emptyDir'));
            }
            return h('div', { className: 'dsh-ssh-list' }, rows);
          })();

          const fileView =
            file === null
              ? null
              : h(
                  'div',
                  { className: 'dsh-ssh-card' },
                  h(
                    'div',
                    { className: 'dsh-ssh-card-head' },
                    h('span', { className: 'dsh-ssh-card-path', title: file.path }, file.path),
                    h(
                      'span',
                      { style: { display: 'flex', alignItems: 'center', gap: 8, flex: '0 0 auto' } },
                      file.readOnly
                        ? h('span', { className: 'dsh-ssh-note' }, t('readOnly'))
                        : draft !== file.original
                          ? h('span', { className: 'dsh-ssh-note' }, t('dirty'))
                          : null,
                      h(
                        'button',
                        { type: 'button', className: 'dsh-ssh-btn', onClick: () => setFile(null) },
                        t('close'),
                      ),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'dsh-ssh-btn primary',
                          disabled: saving || file.readOnly || draft === file.original,
                          onClick: () => void saveFile(),
                        },
                        saving ? t('saving') : t('save'),
                      ),
                    ),
                  ),
                  file.readOnly
                    ? h('div', { className: 'dsh-ssh-note', style: { padding: '10px 12px' } }, t('truncated'))
                    : null,
                  h('textarea', {
                    className: 'dsh-ssh-editor',
                    value: draft,
                    spellCheck: false,
                    readOnly: file.readOnly || saving,
                    onChange: (event) => setDraft(event.target.value),
                  }),
                );

          const commandView = h(
            'div',
            null,
            log.length === 0
              ? null
              : h(
                  'div',
                  { className: 'dsh-ssh-log' },
                  log.map((item) =>
                    h(
                      'div',
                      { key: item.id, className: 'dsh-ssh-log-entry' },
                      h(
                        'div',
                        { className: 'dsh-ssh-log-command' },
                        h('span', { className: 'dsh-ssh-log-command-text' }, `$ ${item.command}`),
                        h(
                          'span',
                          {
                            className: 'dsh-ssh-log-exit',
                            'data-ok': item.exitCode === 0 ? 'true' : 'false',
                          },
                          item.pending === true
                            ? t('connecting')
                            : item.exitCode === null
                              ? item.error || ''
                              : `${t('exit')} ${item.exitCode}`,
                        ),
                      ),
                      item.stdout ? h('pre', { className: 'dsh-ssh-output' }, item.stdout) : null,
                      item.stderr
                        ? h('pre', { className: 'dsh-ssh-output', style: { color: 'var(--dsw-alias-state-error-primary)' } }, item.stderr)
                        : null,
                      item.error && !item.stdout && !item.stderr
                        ? h('pre', { className: 'dsh-ssh-output' }, item.error)
                        : null,
                    ),
                  ),
                ),
            h(
              'div',
              { className: 'dsh-ssh-commandbar' },
              h('input', {
                className: 'dsh-ssh-input',
                value: command,
                spellCheck: false,
                placeholder: t('commandPlaceholder'),
                onChange: (event) => setCommand(event.target.value),
                onKeyDown: (event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void runCommand();
                  }
                },
              }),
              h(
                'button',
                {
                  type: 'button',
                  className: 'dsh-ssh-btn primary',
                  disabled: busy !== null || command.trim() === '',
                  onClick: () => void runCommand(),
                },
                t('run'),
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'dsh-ssh-btn',
                  disabled: log.length === 0,
                  onClick: () => setLog([]),
                },
                t('clear'),
              ),
            ),
            h('div', { className: 'dsh-ssh-note', style: { marginTop: 8 } }, t('commandHint')),
          );

          const hostContent =
            selected === null
              ? h(
                  'div',
                  { className: 'dsh-ssh-empty' },
                  h('div', { className: 'dsh-ssh-empty-title' }, t('noSelection')),
                  h('div', { className: 'dsh-ssh-empty-hint' }, t('noSelectionHint')),
                )
              : h(
                  'div',
                  null,
                  h(
                    'div',
                    { className: 'dsh-ssh-main-head' },
                    h(
                      'div',
                      null,
                      h('div', { className: 'dsh-ssh-host-title' }, selected.name),
                      h(
                        'div',
                        { className: 'dsh-ssh-host-sub' },
                        selected.detail ? `${selected.target} · ${selected.detail}` : selected.target,
                      ),
                      selected.fromConfig
                        ? h(
                            'div',
                            { className: 'dsh-ssh-note', title: t('configHostHint'), style: { marginTop: 4 } },
                            t('configHost'),
                          )
                        : null,
                    ),
                    h(
                      'div',
                      { className: 'dsh-ssh-actions' },
                      h(StatusPill, { status: selected.status, t }),
                      selected.status === 'connected' || selected.status === 'connecting'
                        ? h(
                            'button',
                            {
                              type: 'button',
                              className: 'dsh-ssh-btn',
                              disabled: busy !== null,
                              onClick: () => void disconnect(),
                            },
                            t('disconnect'),
                          )
                        : h(
                            'button',
                            {
                              type: 'button',
                              className: 'dsh-ssh-btn primary',
                              disabled: busy !== null,
                              onClick: () => void connect(),
                            },
                            busy === 'connect' ? t('connecting') : t('connect'),
                          ),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'dsh-ssh-btn',
                          title: t('mountHint'),
                          disabled: busy !== null || path.trim() === '',
                          onClick: () => void mountCurrent(),
                        },
                        busy === 'mount' ? t('mounting') : t('mount'),
                      ),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'dsh-ssh-btn quiet',
                          title: selected.fromConfig ? t('configHostHint') : undefined,
                          disabled: busy !== null || selected.fromConfig,
                          onClick: openEditForm,
                        },
                        t('editHost'),
                      ),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: `dsh-ssh-btn quiet${confirmRemove ? ' danger' : ''}`,
                          title: selected.fromConfig ? t('configHostHint') : t('removeHint'),
                          disabled: busy !== null || selected.fromConfig,
                          onClick: () => void removeHost(),
                        },
                        confirmRemove ? t('confirmRemove') : t('remove'),
                      ),
                    ),
                  ),
                  h(
                    'div',
                    { className: 'dsh-ssh-pathbar' },
                    h('input', {
                      className: 'dsh-ssh-input',
                      value: path,
                      spellCheck: false,
                      placeholder: '/home/user/project',
                      onChange: (event) => setPath(event.target.value),
                      onKeyDown: (event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          setReloadKey((key) => key + 1);
                        }
                      },
                    }),
                    h(
                      'button',
                      { type: 'button', className: 'dsh-ssh-btn', disabled: listing, onClick: () => setReloadKey((key) => key + 1) },
                      t('go'),
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'dsh-ssh-btn',
                        disabled: path === '' || path === '/' || path === '~',
                        onClick: () => {
                          setPath(parentPath(path));
                          setFile(null);
                        },
                      },
                      t('up'),
                    ),
                  ),
                  h(
                    'div',
                    { className: 'dsh-ssh-tabs' },
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'dsh-ssh-tab',
                        'data-active': tab === 'files' ? 'true' : 'false',
                        onClick: () => setTab('files'),
                      },
                      t('filesTab'),
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'dsh-ssh-tab',
                        'data-active': tab === 'command' ? 'true' : 'false',
                        onClick: () => setTab('command'),
                      },
                      t('commandTab'),
                    ),
                  ),
                  tab === 'files' ? filesView : commandView,
                  tab === 'files' ? fileView : null,
                  h('div', { className: 'dsh-ssh-note', style: { marginTop: 12 } }, t('notConnectedHint')),
                );

          return h(
            'div',
            { className: 'dsh-ssh-root' },
            h('style', { key: 'ssh-remote-style' }, CSS),
            h(
              'div',
              { className: 'dsh-ssh-head' },
              h(
                'div',
                null,
                h('div', { className: 'dsh-ssh-title' }, t('title')),
                h('div', { className: 'dsh-ssh-sub' }, t('subtitle')),
              ),
              h(
                'div',
                { className: 'dsh-ssh-actions' },
                h(
                  'button',
                  { type: 'button', className: 'dsh-ssh-btn quiet', onClick: () => void refresh(), disabled: state.loading === true },
                  t('refresh'),
                ),
                h('button', { type: 'button', className: 'dsh-ssh-btn primary', onClick: openAddForm }, t('addHost')),
              ),
            ),
            noticeView,
            h(
              'div',
              { className: 'dsh-ssh-body' },
              h(
                'aside',
                { className: 'dsh-ssh-hosts' },
                h('div', { className: 'dsh-ssh-section-label' }, t('hosts')),
                hostListView,
                h('div', { className: 'dsh-ssh-section-label', style: { marginTop: 16 } }, t('mounts')),
                state.workspaces.length === 0
                  ? h('div', { className: 'dsh-ssh-note', style: { padding: '2px 6px' } }, t('noMounts'))
                  : state.workspaces.map((mount) =>
                      h(
                        'div',
                        { key: mount.id, className: 'dsh-ssh-mount' },
                        h(
                          'div',
                          { className: 'dsh-ssh-mount-head' },
                          h(
                            'span',
                            { className: 'dsh-ssh-mount-title' },
                            h('span', {
                              className: 'dsh-ssh-dot',
                              'data-status': mount.connected === false ? 'disconnected' : 'connected',
                            }),
                            h('span', { className: 'dsh-ssh-host-name', title: mount.remoteRoot }, mount.title),
                          ),
                          h(
                            'span',
                            { className: 'dsh-ssh-host-target' },
                            `${mount.hostName}: ${mount.remoteRoot}${mount.connected === false ? ` · ${t('disconnectedStatus')}` : ''}`,
                          ),
                        ),
                        h(
                          'div',
                          { className: 'dsh-ssh-mount-actions' },
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'dsh-ssh-btn quiet',
                              disabled: mount.connected === false,
                              title: mount.connected === false ? t('disconnectedStatus') : undefined,
                              onClick: () => void openMount(mount),
                            },
                            t('open'),
                          ),
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'dsh-ssh-btn quiet danger',
                              onClick: () => void unmount(mount),
                            },
                            confirmUnmount === mount.id ? t('confirmUnmount') : t('unmount'),
                          ),
                        ),
                      ),
                    ),
              ),
              h(
                'section',
                { className: 'dsh-ssh-main' },
                formView !== null
                  ? formView
                  : state.error !== null
                    ? h(
                        'div',
                        null,
                        h('div', { className: 'dsh-ssh-error' }, state.error),
                        h(
                          'div',
                          { style: { marginTop: 10 } },
                          h(
                            'button',
                            { type: 'button', className: 'dsh-ssh-btn', onClick: () => void refresh() },
                            t('retry'),
                          ),
                        ),
                      )
                    : hostContent,
              ),
            ),
          );
        }

        const t = () => ctx.locale.bind(NS)('title');

        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            {
              name: 'sidebar.panellist',
              id: 'ssh-remote',
              order: 20,
              label: t,
            },
            PanelIcon,
          ),
        );
        ctx.slots.inject('main', () =>
          ctx.slots.register(
            {
              name: 'main',
              key: 'ssh-remote',
            },
            Panel,
          ),
        );
      },
    };
  },
});
