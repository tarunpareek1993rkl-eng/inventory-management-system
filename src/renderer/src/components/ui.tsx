import React, { useEffect } from 'react';
import { AlertTriangle, Check, Info, X, CircleAlert } from 'lucide-react';
import { useApp, type Toast } from '../context/AppContext';
import { statusTone } from '../utils/format';

/** Small, dependency-free building blocks used by every screen. */

export function PageHeader({
  title,
  subtitle,
  actions
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {actions ? <div className="actions no-print">{actions}</div> : null}
    </div>
  );
}

export function Card({
  title,
  actions,
  children,
  tight
}: {
  title?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  tight?: boolean;
}): React.ReactElement {
  return (
    <div className="card">
      {title ? (
        <div className="card-head">
          <span>{title}</span>
          {actions ? <div className="actions">{actions}</div> : null}
        </div>
      ) : null}
      <div className={`card-body${tight ? ' tight' : ''}`}>{children}</div>
    </div>
  );
}

export interface FieldProps {
  label: string;
  required?: boolean;
  error?: string | null;
  help?: string;
  className?: string;
  children: React.ReactNode;
}

export function Field({ label, required, error, help, className, children }: FieldProps): React.ReactElement {
  return (
    <div className={`field${className ? ` ${className}` : ''}`}>
      <label>
        {label} {required ? <span className="req">*</span> : null}
      </label>
      {children}
      {error ? <span className="error">{error}</span> : null}
      {help && !error ? <span className="help">{help}</span> : null}
    </div>
  );
}

export function TextInput({
  label,
  value,
  onChange,
  type = 'text',
  required,
  error,
  help,
  placeholder,
  disabled,
  className,
  maxLength,
  autoFocus,
  min,
  max,
  step
}: {
  label: string;
  value: string | number | null | undefined;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
  error?: string | null;
  help?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  maxLength?: number;
  autoFocus?: boolean;
  min?: string | number;
  max?: string | number;
  step?: string | number;
}): React.ReactElement {
  return (
    <Field label={label} required={required} error={error} help={help} className={className}>
      <input
        type={type}
        value={value === null || value === undefined ? '' : String(value)}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        maxLength={maxLength}
        autoFocus={autoFocus}
        min={min}
        max={max}
        step={step}
      />
    </Field>
  );
}

export function SelectInput({
  label,
  value,
  onChange,
  options,
  required,
  error,
  help,
  disabled,
  className,
  placeholder = '-- select --',
  allowEmpty = true
}: {
  label: string;
  value: string | number | null | undefined;
  onChange: (value: string) => void;
  options: { value: string | number; label: string }[];
  required?: boolean;
  error?: string | null;
  help?: string;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  allowEmpty?: boolean;
}): React.ReactElement {
  return (
    <Field label={label} required={required} error={error} help={help} className={className}>
      <select
        value={value === null || value === undefined ? '' : String(value)}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
      >
        {allowEmpty ? <option value="">{placeholder}</option> : null}
        {options.map((option) => (
          <option key={String(option.value)} value={String(option.value)}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function TextArea({
  label,
  value,
  onChange,
  rows = 3,
  className,
  error,
  placeholder
}: {
  label: string;
  value: string | null | undefined;
  onChange: (value: string) => void;
  rows?: number;
  className?: string;
  error?: string | null;
  placeholder?: string;
}): React.ReactElement {
  return (
    <Field label={label} error={error} className={className}>
      <textarea
        rows={rows}
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
      />
    </Field>
  );
}

export function CheckboxInput({
  label,
  checked,
  onChange,
  disabled,
  className
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}): React.ReactElement {
  return (
    <div className={`field inline${className ? ` ${className}` : ''}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <label>{label}</label>
    </div>
  );
}

export function Pill({ value, tone }: { value?: string | null; tone?: string }): React.ReactElement {
  const cls = tone ?? statusTone(value);
  return <span className={`pill ${cls}`}>{(value ?? '').replace(/_/g, ' ') || '-'}</span>;
}

export function Modal({
  title,
  subtitle,
  size = 'md',
  onClose,
  footer,
  children,
  icon
}: {
  title: string;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  onClose: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
  icon?: React.ReactNode;
}): React.ReactElement {
  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const sizeClass = size === 'xl' ? '' : size;

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className={`modal ${sizeClass}`} role="dialog" aria-modal="true">
        <div className="modal-head">
          {icon}
          <div>
            <h3>{title}</h3>
            {subtitle ? <div className="sub">{subtitle}</div> : null}
          </div>
          <button type="button" className="btn ghost icon no-print" style={{ marginLeft: 'auto' }} onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot no-print">{footer}</div> : null}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirm',
  tone = 'danger',
  busy,
  onConfirm,
  onCancel
}: {
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  tone?: 'danger' | 'primary';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}): React.ReactElement {
  return (
    <Modal
      title={title}
      size="sm"
      onClose={onCancel}
      icon={<AlertTriangle size={18} color="var(--warn-500)" />}
      footer={
        <>
          <button type="button" className="btn" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={`btn ${tone}`} onClick={onConfirm} disabled={busy}>
            {busy ? <span className="spinner" /> : null}
            {confirmLabel}
          </button>
        </>
      }
    >
      <div style={{ lineHeight: 1.6 }}>{message}</div>
    </Modal>
  );
}

export function EmptyState({
  icon,
  title,
  hint
}: {
  icon?: React.ReactNode;
  title: string;
  hint?: string;
}): React.ReactElement {
  return (
    <div className="empty-state">
      {icon ? <div className="icon">{icon}</div> : null}
      <div className="bold">{title}</div>
      {hint ? <div className="small">{hint}</div> : null}
    </div>
  );
}

export function Loading({ label = 'Loading...' }: { label?: string }): React.ReactElement {
  return (
    <div className="loading-block">
      <span className="spinner" />
      <span className="small">{label}</span>
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  color = 'var(--brand-500)',
  background = 'var(--brand-50)',
  onClick
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon: React.ReactNode;
  color?: string;
  background?: string;
  onClick?: () => void;
}): React.ReactElement {
  return (
    <div className={`stat${onClick ? ' clickable' : ''}`} onClick={onClick}>
      <div className="icon" style={{ background, color }}>
        {icon}
      </div>
      <div style={{ minWidth: 0 }}>
        <div className="value">{value}</div>
        <div className="label">{label}</div>
        {hint ? <div className="hint">{hint}</div> : null}
      </div>
    </div>
  );
}

export function ToastStack(): React.ReactElement {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="toast-stack no-print">
      {toasts.map((toast: Toast) => (
        <div key={toast.id} className={`toast ${toast.kind}`} onClick={() => dismissToast(toast.id)}>
          {toast.kind === 'success' ? (
            <Check size={16} color="var(--ok-500)" />
          ) : toast.kind === 'error' ? (
            <CircleAlert size={16} color="var(--err-500)" />
          ) : toast.kind === 'warn' ? (
            <AlertTriangle size={16} color="var(--warn-500)" />
          ) : (
            <Info size={16} color="var(--brand-500)" />
          )}
          <div className="msg">{toast.message}</div>
        </div>
      ))}
    </div>
  );
}

/** Renders children only when the signed-in user holds the permission. */
export function Can({
  permission,
  children,
  fallback = null
}: {
  permission: Parameters<ReturnType<typeof useApp>['can']>[0];
  children: React.ReactNode;
  fallback?: React.ReactNode;
}): React.ReactElement {
  const { can } = useApp();
  return <>{can(permission) ? children : fallback}</>;
}
