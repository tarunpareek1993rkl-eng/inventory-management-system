import React from 'react';
import { Keyboard } from 'lucide-react';
import { Modal } from './ui';

const SHORTCUTS: [string, string][] = [
  ['Ctrl + K', 'Global search (drivers, vehicles)'],
  ['Ctrl + 1', 'Dashboard'],
  ['Ctrl + 2', 'Drivers'],
  ['Ctrl + 3', 'Vehicles'],
  ['Ctrl + 4', 'Handover / Takeover'],
  ['Ctrl + 5', 'Attendance'],
  ['Ctrl + 6', 'Payroll'],
  ['Ctrl + R', 'Reports'],
  ['Ctrl + P', 'Print the current view'],
  ['Ctrl + D', 'Switch between light and dark mode'],
  ['Ctrl + ,', 'Settings'],
  ['F1', 'This shortcut list'],
  ['Esc', 'Close the open dialog'],
  ['Enter', 'Save the open form'],
  ['Alt + F4', 'Exit the application']
];

export function ShortcutHelp({ onClose }: { onClose: () => void }): React.ReactElement {
  return (
    <Modal
      title="Keyboard shortcuts"
      subtitle="Work without leaving the keyboard"
      size="md"
      onClose={onClose}
      icon={<Keyboard size={18} />}
      footer={
        <button type="button" className="btn primary" onClick={onClose}>
          Close
        </button>
      }
    >
      <div className="shortcut-list">
        {SHORTCUTS.map(([keys, description]) => (
          <div key={keys}>
            <span>{description}</span>
            <kbd>{keys}</kbd>
          </div>
        ))}
      </div>
    </Modal>
  );
}
