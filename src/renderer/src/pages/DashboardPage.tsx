import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  UserCheck,
  UserX,
  Truck,
  ParkingCircle,
  UserMinus,
  TruckIcon,
  IndianRupee,
  HandCoins,
  ReceiptText,
  Building2,
  TriangleAlert,
  RefreshCw,
  ArrowLeftRight
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api/client';
import { useAsync } from '../utils/hooks';
import { Card, Loading, PageHeader, Pill, SelectInput, StatCard } from '../components/ui';
import { BarChart, DoughnutChart, LineChart } from '../components/Charts';
import { formatDate, formatMoneyShort, formatNumber } from '../utils/format';

/** Management overview: ten cards, six charts and the compliance alert list. */
export function DashboardPage(): React.ReactElement {
  const { branches, notify } = useApp();
  const navigate = useNavigate();
  const [branchId, setBranchId] = useState<number | null>(null);

  const stats = useAsync(() => api.dashboard.stats(branchId), [branchId]);
  const charts = useAsync(() => api.dashboard.charts(branchId), [branchId]);
  const alerts = useAsync(() => api.dashboard.alerts(branchId), [branchId]);
  const recent = useAsync(() => api.dashboard.recent(), []);

  const reloadAll = async (): Promise<void> => {
    await Promise.all([stats.reload(), charts.reload(), alerts.reload(), recent.reload()]);
    notify('Dashboard refreshed.', 'success');
  };

  const s = stats.data;
  const c = charts.data;

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle="Fleet, workforce and payroll at a glance"
        actions={
          <>
            <SelectInput
              label="Branch"
              value={branchId ?? ''}
              onChange={(value) => setBranchId(value ? Number(value) : null)}
              options={branches.map((branch) => ({ value: branch.id, label: branch.name }))}
              placeholder="All branches"
              className="nowrap"
            />
            <button type="button" className="btn" onClick={reloadAll} style={{ alignSelf: 'flex-end' }}>
              <RefreshCw size={15} /> Refresh
            </button>
          </>
        }
      />

      {stats.loading && !s ? (
        <Loading label="Loading dashboard..." />
      ) : s ? (
        <>
          <div className="grid-cards mb-2">
            <StatCard
              label="Total drivers"
              value={formatNumber(s.total_drivers)}
              icon={<Users size={20} />}
              onClick={() => navigate('/drivers')}
            />
            <StatCard
              label="Active drivers"
              value={formatNumber(s.active_drivers)}
              icon={<UserCheck size={20} />}
              color="var(--ok-500)"
              background="var(--ok-bg)"
              onClick={() => navigate('/drivers')}
            />
            <StatCard
              label="Inactive drivers"
              value={formatNumber(s.inactive_drivers)}
              icon={<UserX size={20} />}
              color="var(--err-500)"
              background="var(--err-bg)"
              onClick={() => navigate('/drivers')}
            />
            <StatCard
              label="Vehicles running"
              value={formatNumber(s.vehicles_running)}
              hint={`${formatNumber(s.total_vehicles)} in fleet`}
              icon={<Truck size={20} />}
              color="var(--ok-500)"
              background="var(--ok-bg)"
              onClick={() => navigate('/vehicles')}
            />
            <StatCard
              label="Vehicles idle"
              value={formatNumber(s.vehicles_idle)}
              icon={<ParkingCircle size={20} />}
              color="var(--warn-500)"
              background="var(--warn-bg)"
              onClick={() => navigate('/vehicles')}
            />
            <StatCard
              label="Drivers without vehicle"
              value={formatNumber(s.drivers_without_vehicle)}
              icon={<UserMinus size={20} />}
              color="var(--warn-500)"
              background="var(--warn-bg)"
              onClick={() => navigate('/handover')}
            />
            <StatCard
              label="Vehicles without driver"
              value={formatNumber(s.vehicles_without_driver)}
              icon={<TruckIcon size={20} />}
              color="var(--info-500)"
              background="var(--info-bg)"
              onClick={() => navigate('/handover')}
            />
            <StatCard
              label="Monthly salary"
              value={formatMoneyShort(s.monthly_salary)}
              hint="Current month"
              icon={<IndianRupee size={20} />}
              onClick={() => navigate('/payroll')}
            />
            <StatCard
              label="Advance outstanding"
              value={formatMoneyShort(s.total_advance)}
              icon={<HandCoins size={20} />}
              color="var(--warn-500)"
              background="var(--warn-bg)"
              onClick={() => navigate('/advances')}
            />
            <StatCard
              label="Fines pending"
              value={formatMoneyShort(s.total_fine)}
              icon={<ReceiptText size={20} />}
              color="var(--err-500)"
              background="var(--err-bg)"
              onClick={() => navigate('/fines')}
            />
            <StatCard
              label="Branches"
              value={formatNumber(s.total_branches)}
              icon={<Building2 size={20} />}
              onClick={() => navigate('/settings')}
            />
            <StatCard
              label="Expiring documents"
              value={formatNumber(s.expiring_documents + s.expiring_vehicle_docs)}
              hint={`${s.expiring_documents} driver | ${s.expiring_vehicle_docs} vehicle`}
              icon={<TriangleAlert size={20} />}
              color="var(--err-500)"
              background="var(--err-bg)"
              onClick={() => navigate('/documents')}
            />
          </div>

          {c ? (
            <>
              <div className="grid-2 mb-2">
                <Card title="Salary trend (last 12 months)">
                  <LineChart labels={c.salary_trend.labels} values={c.salary_trend.values} label="Net salary" currency />
                </Card>
                <Card title="Attendance trend (vehicle days)">
                  <BarChart
                    labels={c.attendance_trend.labels}
                    datasets={[{ label: 'Vehicle days', values: c.attendance_trend.values }]}
                  />
                </Card>
              </div>

              <div className="grid-3 mb-2">
                <Card title="Vehicle allocation">
                  <DoughnutChart labels={c.vehicle_allocation.labels} values={c.vehicle_allocation.values} />
                </Card>
                <Card title="Vehicle utilisation by type (%)">
                  {c.vehicle_utilization.labels.length ? (
                    <BarChart
                      labels={c.vehicle_utilization.labels}
                      datasets={[{ label: 'Allocated %', values: c.vehicle_utilization.values, color: '#0891b2' }]}
                      horizontal
                    />
                  ) : (
                    <div className="empty-state small">No vehicles recorded yet.</div>
                  )}
                </Card>
                <Card title="Driver transfers">
                  {c.driver_transfers.labels.length ? (
                    <BarChart
                      labels={c.driver_transfers.labels}
                      datasets={[{ label: 'Transfers', values: c.driver_transfers.values, color: '#7c3aed' }]}
                    />
                  ) : (
                    <div className="empty-state small">No transfers in the last 12 months.</div>
                  )}
                </Card>
              </div>

              <div className="grid-2 mb-2">
                <Card title="Branch statistics">
                  {c.branch_statistics.labels.length ? (
                    <BarChart
                      labels={c.branch_statistics.labels}
                      datasets={[
                        { label: 'Drivers', values: c.branch_statistics.drivers, color: '#2563eb' },
                        { label: 'Vehicles', values: c.branch_statistics.vehicles, color: '#16a34a' }
                      ]}
                    />
                  ) : (
                    <div className="empty-state small">Add branches in Settings to see this chart.</div>
                  )}
                </Card>

                <Card
                  title="Document &amp; fitness alerts"
                  actions={<span className="small muted">next 45 days</span>}
                >
                  <div style={{ maxHeight: 240, overflowY: 'auto' }}>
                    {alerts.loading ? <Loading label="Checking expiries..." /> : null}
                    {!alerts.loading && (alerts.data?.length ?? 0) === 0 ? (
                      <div className="empty-state small">Nothing expires in the next 45 days.</div>
                    ) : null}
                    {alerts.data?.slice(0, 40).map((alert, index) => (
                      <div className="alert-row" key={`${alert.kind}-${alert.entity_id}-${alert.doc_type}-${index}`}>
                        <TriangleAlert
                          size={15}
                          color={alert.days_to_expiry < 0 ? 'var(--err-500)' : 'var(--warn-500)'}
                        />
                        <div>
                          <div className="bold">{alert.title}</div>
                          <div className="small muted">
                            {alert.doc_type.replace(/_/g, ' ')} | {alert.subtitle}
                          </div>
                        </div>
                        <div className="when">
                          <Pill
                            value={
                              alert.days_to_expiry < 0
                                ? `expired ${Math.abs(alert.days_to_expiry)}d`
                                : `${alert.days_to_expiry}d left`
                            }
                            tone={alert.days_to_expiry < 0 ? 'err' : alert.days_to_expiry <= 15 ? 'warn' : 'info'}
                          />
                          <div className="small muted right">{formatDate(alert.expiry_date)}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>

              <Card title="Recent vehicle handovers" actions={<ArrowLeftRight size={15} />}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Transaction</th>
                      <th>Date</th>
                      <th>Vehicle</th>
                      <th>From driver</th>
                      <th>To driver</th>
                      <th>Reason</th>
                      <th>Branch</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(recent.data ?? []).map((row) => (
                      <tr key={row.id}>
                        <td className="mono">{row.txn_no}</td>
                        <td>{formatDate(row.txn_date)}</td>
                        <td>
                          <span className="cell-vehicle">{row.vehicle_no}</span>
                        </td>
                        <td>{row.old_driver_name ?? '-'}</td>
                        <td>{row.new_driver_name ?? <span className="muted">Returned to fleet</span>}</td>
                        <td className="small">{String(row.reason).replace(/_/g, ' ')}</td>
                        <td>{row.branch_name ?? '-'}</td>
                      </tr>
                    ))}
                    {(recent.data ?? []).length === 0 ? (
                      <tr>
                        <td colSpan={7} className="center muted">
                          No handover transactions recorded yet.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </Card>
            </>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
