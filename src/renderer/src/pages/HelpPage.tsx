import React from 'react';
import { BookOpen, ArrowLeftRight, CalendarDays, Wallet, Database, Shield, Keyboard } from 'lucide-react';
import { Card, PageHeader } from '../components/ui';

/**
 * Built-in user manual. Offline installations rarely keep the PDF manual to
 * hand, so the essential workflow lives inside the application.
 */
export function HelpPage(): React.ReactElement {
  return (
    <div>
      <PageHeader
        title="User Manual"
        subtitle="How the system fits together, and the order of work for a normal month"
      />

      <div className="grid-2">
        <Card title={<span className="flex" style={{ gap: 8 }}><BookOpen size={16} /> Getting started</span>}>
          <ol style={{ lineHeight: 1.8, paddingLeft: 18 }}>
            <li>
              <strong>Settings &gt; Company</strong> - enter the company name, address and logo. Everything printed uses
              them.
            </li>
            <li>
              <strong>Settings &gt; Branches</strong> - create your depots or offices.
            </li>
            <li>
              <strong>Settings &gt; Salary rules</strong> - choose the salary basis, weekly off treatment and whether
              advances and fines are recovered automatically.
            </li>
            <li>
              <strong>Settings &gt; Users</strong> - create one account per person and give each the smallest role that
              lets them work.
            </li>
            <li>
              <strong>Vehicles</strong> and <strong>Drivers</strong> - load the fleet and the workforce.
            </li>
            <li>
              <strong>Handover / Takeover</strong> - record who holds which vehicle. From this point attendance builds
              itself.
            </li>
          </ol>
        </Card>

        <Card title={<span className="flex" style={{ gap: 8 }}><ArrowLeftRight size={16} /> Handover / takeover</span>}>
          <p>Every change of vehicle is one transaction. Saving it does four things automatically:</p>
          <ul style={{ lineHeight: 1.8 }}>
            <li>closes the running allocation of that vehicle on the handover date;</li>
            <li>closes any other vehicle the incoming driver was holding;</li>
            <li>opens a new allocation from the takeover date;</li>
            <li>updates the current driver on the vehicle master.</li>
          </ul>
          <p className="small muted">
            Only the newest transaction of a vehicle can be reversed, and never once the payroll for that period has
            been finalised. That is what keeps the history trustworthy.
          </p>
        </Card>

        <Card title={<span className="flex" style={{ gap: 8 }}><CalendarDays size={16} /> Attendance</span>}>
          <p>
            The attendance sheet is <strong>never typed in</strong>. Each cell shows the vehicle number the driver held
            on that day; a blank cell means no vehicle was allocated, and approved leave shows the leave type.
          </p>
          <p>
            If a day looks wrong, correct the handover / takeover transaction behind it - the sheet updates
            immediately.
          </p>
        </Card>

        <Card title={<span className="flex" style={{ gap: 8 }}><Wallet size={16} /> Monthly payroll</span>}>
          <ol style={{ lineHeight: 1.8, paddingLeft: 18 }}>
            <li>Record leave, advances and fines during the month.</li>
            <li>Check the attendance sheet for the month.</li>
            <li>
              <strong>Payroll &gt; Generate</strong> - the register is created as a draft; advances and fines are
              recovered automatically.
            </li>
            <li>Review the register. If something is wrong, fix the source data and press Regenerate.</li>
            <li>
              <strong>Finalise</strong> when the figures are agreed - attendance for the period is then locked.
            </li>
            <li>Print or export the salary slips, then mark the run as paid.</li>
          </ol>
          <p className="small muted">
            Deleting or regenerating a draft reverses every recovery it made, so advance balances stay correct no
            matter how many times you regenerate.
          </p>
        </Card>

        <Card title={<span className="flex" style={{ gap: 8 }}><Database size={16} /> Backups</span>}>
          <p>
            A backup is taken automatically at start-up (configurable), and you can take one at any time from
            <strong> Backup &amp; Restore</strong>. Each backup copies the database and its key file together.
          </p>
          <p className="small muted">
            Keep backups on a second drive or a USB disk. To move the installation to another computer, copy both the
            <span className="mono"> .db</span> and the <span className="mono">.db.key</span> file and restore them
            there.
          </p>
        </Card>

        <Card title={<span className="flex" style={{ gap: 8 }}><Shield size={16} /> Roles</span>}>
          <table className="table">
            <thead>
              <tr>
                <th>Role</th>
                <th>Typical use</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="bold">Administrator</td>
                <td>Everything, including users, permissions and restore.</td>
              </tr>
              <tr>
                <td className="bold">HR</td>
                <td>Drivers, documents, leave and transfers; read-only on payroll.</td>
              </tr>
              <tr>
                <td className="bold">Accounts</td>
                <td>Payroll, advances and fines; read-only on masters.</td>
              </tr>
              <tr>
                <td className="bold">Operations</td>
                <td>Vehicles and handover / takeover; read-only elsewhere.</td>
              </tr>
              <tr>
                <td className="bold">Read Only</td>
                <td>Management view: can see everything, change nothing.</td>
              </tr>
            </tbody>
          </table>
          <p className="small muted mt-1">
            Individual permissions can be granted or revoked per user in Settings &gt; Users &gt; Permissions.
          </p>
        </Card>

        <Card title={<span className="flex" style={{ gap: 8 }}><Keyboard size={16} /> Keyboard shortcuts</span>}>
          <div className="shortcut-list">
            <div>
              <span>Global search</span>
              <kbd>Ctrl + K</kbd>
            </div>
            <div>
              <span>Dashboard / Drivers / Vehicles</span>
              <kbd>Ctrl + 1 / 2 / 3</kbd>
            </div>
            <div>
              <span>Handover / Attendance / Payroll</span>
              <kbd>Ctrl + 4 / 5 / 6</kbd>
            </div>
            <div>
              <span>Reports</span>
              <kbd>Ctrl + R</kbd>
            </div>
            <div>
              <span>Print current view</span>
              <kbd>Ctrl + P</kbd>
            </div>
            <div>
              <span>Light / dark mode</span>
              <kbd>Ctrl + D</kbd>
            </div>
            <div>
              <span>Settings</span>
              <kbd>Ctrl + ,</kbd>
            </div>
            <div>
              <span>Shortcut list</span>
              <kbd>F1</kbd>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
