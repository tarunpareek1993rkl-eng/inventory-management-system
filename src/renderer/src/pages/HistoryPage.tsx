import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { History, Truck, User, Printer } from 'lucide-react';
import type { DriverHistory, VehicleHistory } from '@shared/types';
import { LEAVE_TYPE_LABELS, DOCUMENT_TYPE_LABELS, type DocumentType, type LeaveType } from '@shared/constants';
import { api, type DriverOption, type VehicleOption } from '../api/client';
import { useApp } from '../context/AppContext';
import { useAsync } from '../utils/hooks';
import { Card, EmptyState, Loading, PageHeader, Pill, SelectInput } from '../components/ui';
import { formatDate, formatMoney, monthLabel } from '../utils/format';
import { escapeHtml, printHeader, printHtml } from '../utils/exporters';

/**
 * Complete history for one driver or one vehicle: allocations, handovers,
 * transfers, salary, advances, fines, leave and documents in a single view.
 */
export function HistoryPage(): React.ReactElement {
  const { settings } = useApp();
  const [params, setParams] = useSearchParams();
  const [mode, setMode] = useState<'driver' | 'vehicle'>(params.get('vehicle') ? 'vehicle' : 'driver');
  const [driverId, setDriverId] = useState(params.get('driver') ?? '');
  const [vehicleId, setVehicleId] = useState(params.get('vehicle') ?? '');

  const drivers = useAsync<DriverOption[]>(() => api.drivers.options(null), []);
  const vehicles = useAsync<VehicleOption[]>(() => api.vehicles.options(null), []);

  useEffect(() => {
    const driver = params.get('driver');
    const vehicle = params.get('vehicle');
    if (driver) {
      setMode('driver');
      setDriverId(driver);
    } else if (vehicle) {
      setMode('vehicle');
      setVehicleId(vehicle);
    }
  }, [params]);

  const driverHistory = useAsync<DriverHistory | null>(
    () => (mode === 'driver' && driverId ? api.history.driver(Number(driverId)) : Promise.resolve(null)),
    [mode, driverId]
  );
  const vehicleHistory = useAsync<VehicleHistory | null>(
    () => (mode === 'vehicle' && vehicleId ? api.history.vehicle(Number(vehicleId)) : Promise.resolve(null)),
    [mode, vehicleId]
  );

  const company = {
    name: settings?.company.company_name ?? 'Company',
    address: settings?.company.company_address ?? '',
    phone: settings?.company.company_phone ?? ''
  };

  const printDriver = async (data: DriverHistory): Promise<void> => {
    const logo = await api.settings.logo().catch(() => null);
    const rows = data.allocations
      .map(
        (allocation) =>
          `<tr><td>${escapeHtml(allocation.vehicle_no)}</td><td>${escapeHtml(
            formatDate(allocation.from_date)
          )}</td><td>${escapeHtml(allocation.to_date ? formatDate(allocation.to_date) : 'Running')}</td><td class="num">${Math.max(
            0,
            Math.round(Number(allocation.days ?? 0))
          )}</td></tr>`
      )
      .join('');
    printHtml(
      `Driver history - ${data.driver.name}`,
      `${printHeader({ ...company, logo }, 'Driver History', `${data.driver.name} (${data.driver.driver_code})`)}
       <div class="kv">
         <div><span>Mobile</span><span>${escapeHtml(data.driver.mobile)}</span></div>
         <div><span>Branch</span><span>${escapeHtml(data.driver.branch_name ?? '-')}</span></div>
         <div><span>Licence</span><span>${escapeHtml(data.driver.licence_no ?? '-')}</span></div>
         <div><span>Joining date</span><span>${escapeHtml(formatDate(data.driver.joining_date))}</span></div>
         <div><span>Status</span><span>${escapeHtml(data.driver.status)}</span></div>
         <div><span>Monthly salary</span><span>${escapeHtml(formatMoney(data.driver.monthly_salary))}</span></div>
       </div>
       <p style="font-weight:700;font-size:11px;margin:8px 0 4px">Vehicle allocation history</p>
       <table><thead><tr><th>Vehicle</th><th>From</th><th>To</th><th class="num">Days</th></tr></thead>
       <tbody>${rows || '<tr><td colspan="4">No allocation recorded</td></tr>'}</tbody></table>`,
      'portrait'
    );
  };

  return (
    <div>
      <PageHeader title="History" subtitle="Everything recorded against a driver or a vehicle" />

      <div className="tabs no-print">
        <button
          type="button"
          className={`tab${mode === 'driver' ? ' active' : ''}`}
          onClick={() => {
            setMode('driver');
            setParams({});
          }}
        >
          Driver history
        </button>
        <button
          type="button"
          className={`tab${mode === 'vehicle' ? ' active' : ''}`}
          onClick={() => {
            setMode('vehicle');
            setParams({});
          }}
        >
          Vehicle history
        </button>
      </div>

      <div className="toolbar">
        {mode === 'driver' ? (
          <SelectInput
            label="Driver"
            value={driverId}
            onChange={(value) => {
              setDriverId(value);
              setParams(value ? { driver: value } : {});
            }}
            options={(drivers.data ?? []).map((driver) => ({
              value: driver.id,
              label: `${driver.name} (${driver.driver_code})`
            }))}
            className="grow"
            placeholder="Select a driver"
          />
        ) : (
          <SelectInput
            label="Vehicle"
            value={vehicleId}
            onChange={(value) => {
              setVehicleId(value);
              setParams(value ? { vehicle: value } : {});
            }}
            options={(vehicles.data ?? []).map((vehicle) => ({ value: vehicle.id, label: vehicle.vehicle_no }))}
            className="grow"
            placeholder="Select a vehicle"
          />
        )}
        {mode === 'driver' && driverHistory.data ? (
          <button type="button" className="btn" onClick={() => printDriver(driverHistory.data as DriverHistory)}>
            <Printer size={15} /> Print
          </button>
        ) : null}
      </div>

      {mode === 'driver' ? (
        driverHistory.loading ? (
          <Loading />
        ) : !driverHistory.data ? (
          <Card>
            <EmptyState icon={<User size={30} />} title="Select a driver" hint="Pick a driver to see the full record." />
          </Card>
        ) : (
          <DriverHistoryView data={driverHistory.data} />
        )
      ) : vehicleHistory.loading ? (
        <Loading />
      ) : !vehicleHistory.data ? (
        <Card>
          <EmptyState icon={<Truck size={30} />} title="Select a vehicle" hint="Pick a vehicle to see its full record." />
        </Card>
      ) : (
        <VehicleHistoryView data={vehicleHistory.data} />
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }): React.ReactElement {
  return (
    <Card title={title} tight>
      {children}
    </Card>
  );
}

function DriverHistoryView({ data }: { data: DriverHistory }): React.ReactElement {
  const driver = data.driver;
  return (
    <div className="flex-col" style={{ gap: 14 }}>
      <Card
        title={
          <span className="flex" style={{ gap: 8 }}>
            <History size={16} /> {driver.name} ({driver.driver_code})
          </span>
        }
      >
        <dl className="kv" style={{ gridTemplateColumns: '150px 1fr 150px 1fr' }}>
          <dt>Mobile</dt>
          <dd>{driver.mobile}</dd>
          <dt>Branch</dt>
          <dd>{driver.branch_name ?? '-'}</dd>
          <dt>Father name</dt>
          <dd>{driver.father_name ?? '-'}</dd>
          <dt>Category</dt>
          <dd>{driver.category ?? '-'}</dd>
          <dt>Licence</dt>
          <dd>
            {driver.licence_no ?? '-'} {driver.licence_expiry ? `(exp. ${formatDate(driver.licence_expiry)})` : ''}
          </dd>
          <dt>Joining date</dt>
          <dd>{formatDate(driver.joining_date)}</dd>
          <dt>Monthly salary</dt>
          <dd>{formatMoney(driver.monthly_salary)}</dd>
          <dt>Status</dt>
          <dd>
            <Pill value={driver.status} />
          </dd>
          <dt>Current vehicle</dt>
          <dd>{driver.current_vehicle ? <span className="cell-vehicle">{driver.current_vehicle}</span> : 'None'}</dd>
          <dt>Leaving date</dt>
          <dd>{driver.leaving_date ? formatDate(driver.leaving_date) : '-'}</dd>
        </dl>
      </Card>

      <Section title={`Vehicle allocation history (${data.allocations.length})`}>
        <table className="table">
          <thead>
            <tr>
              <th>Vehicle</th>
              <th>From</th>
              <th>To</th>
              <th className="num">Days</th>
              <th>Branch</th>
            </tr>
          </thead>
          <tbody>
            {data.allocations.map((row) => (
              <tr key={row.id}>
                <td>
                  <span className="cell-vehicle">{row.vehicle_no}</span>
                </td>
                <td>{formatDate(row.from_date)}</td>
                <td>{row.to_date ? formatDate(row.to_date) : <span className="pill ok">running</span>}</td>
                <td className="num">{Math.max(0, Math.round(Number(row.days ?? 0)))}</td>
                <td>{row.branch_name ?? '-'}</td>
              </tr>
            ))}
            {data.allocations.length === 0 ? (
              <tr>
                <td colSpan={5} className="center muted">
                  No vehicle has been allocated to this driver.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </Section>

      <Section title={`Handover / takeover transactions (${data.handovers.length})`}>
        <table className="table">
          <thead>
            <tr>
              <th>Transaction</th>
              <th>Date</th>
              <th>Vehicle</th>
              <th>Event</th>
              <th>Counterpart</th>
              <th>Reason</th>
            </tr>
          </thead>
          <tbody>
            {data.handovers.map((row) => {
              const isTakeover = row.new_driver_id === driver.id;
              return (
                <tr key={row.id}>
                  <td className="mono">{row.txn_no}</td>
                  <td>{formatDate(row.txn_date)}</td>
                  <td>
                    <span className="cell-vehicle">{row.vehicle_no}</span>
                  </td>
                  <td>
                    <Pill value={isTakeover ? 'TAKEOVER' : 'HANDOVER'} tone={isTakeover ? 'ok' : 'warn'} />
                  </td>
                  <td>{isTakeover ? (row.old_driver_name ?? '-') : (row.new_driver_name ?? 'Fleet')}</td>
                  <td className="small">{String(row.reason).replace(/_/g, ' ')}</td>
                </tr>
              );
            })}
            {data.handovers.length === 0 ? (
              <tr>
                <td colSpan={6} className="center muted">
                  No transactions.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </Section>

      <div className="grid-2">
        <Section title={`Salary history (${data.payroll.length})`}>
          <table className="table">
            <thead>
              <tr>
                <th>Period</th>
                <th className="num">Payable days</th>
                <th className="num">Earned</th>
                <th className="num">Deductions</th>
                <th className="num">Net</th>
              </tr>
            </thead>
            <tbody>
              {data.payroll.map((row) => (
                <tr key={row.id}>
                  <td>{monthLabel(row.period_year, row.period_month)}</td>
                  <td className="num">{row.working_days}</td>
                  <td className="num">{formatMoney(row.salary_earned)}</td>
                  <td className="num">
                    {formatMoney(row.advance_deduction + row.fine_deduction + row.other_deduction)}
                  </td>
                  <td className="num bold">{formatMoney(row.net_salary)}</td>
                </tr>
              ))}
              {data.payroll.length === 0 ? (
                <tr>
                  <td colSpan={5} className="center muted">
                    No salary generated yet.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </Section>

        <Section title={`Transfer history (${data.transfers.length})`}>
          <table className="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>From</th>
                <th>To</th>
                <th>Reason</th>
              </tr>
            </thead>
            <tbody>
              {data.transfers.map((row) => (
                <tr key={row.id}>
                  <td>{formatDate(row.transfer_date)}</td>
                  <td>{row.from_branch_name ?? '-'}</td>
                  <td>{row.to_branch_name ?? '-'}</td>
                  <td className="small">{row.reason ?? '-'}</td>
                </tr>
              ))}
              {data.transfers.length === 0 ? (
                <tr>
                  <td colSpan={4} className="center muted">
                    No transfers.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </Section>

        <Section title={`Advance history (${data.advances.length})`}>
          <table className="table">
            <thead>
              <tr>
                <th>Advance</th>
                <th>Date</th>
                <th className="num">Amount</th>
                <th className="num">Balance</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {data.advances.map((row) => (
                <tr key={row.id}>
                  <td className="mono">{row.advance_no}</td>
                  <td>{formatDate(row.advance_date)}</td>
                  <td className="num">{formatMoney(row.amount)}</td>
                  <td className="num">{formatMoney(row.balance)}</td>
                  <td>
                    <Pill value={row.status} />
                  </td>
                </tr>
              ))}
              {data.advances.length === 0 ? (
                <tr>
                  <td colSpan={5} className="center muted">
                    No advances.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </Section>

        <Section title={`Fine history (${data.fines.length})`}>
          <table className="table">
            <thead>
              <tr>
                <th>Fine</th>
                <th>Date</th>
                <th>Reason</th>
                <th className="num">Amount</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {data.fines.map((row) => (
                <tr key={row.id}>
                  <td className="mono">{row.fine_no}</td>
                  <td>{formatDate(row.fine_date)}</td>
                  <td className="small">{row.reason}</td>
                  <td className="num">{formatMoney(row.amount)}</td>
                  <td>
                    <Pill value={row.status} />
                  </td>
                </tr>
              ))}
              {data.fines.length === 0 ? (
                <tr>
                  <td colSpan={5} className="center muted">
                    No fines.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </Section>

        <Section title={`Leave history (${data.leaves.length})`}>
          <table className="table">
            <thead>
              <tr>
                <th>Type</th>
                <th>From</th>
                <th>To</th>
                <th className="num">Days</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {data.leaves.map((row) => (
                <tr key={row.id}>
                  <td>{LEAVE_TYPE_LABELS[row.leave_type as LeaveType]}</td>
                  <td>{formatDate(row.from_date)}</td>
                  <td>{formatDate(row.to_date)}</td>
                  <td className="num">{row.days}</td>
                  <td>
                    <Pill value={row.status} />
                  </td>
                </tr>
              ))}
              {data.leaves.length === 0 ? (
                <tr>
                  <td colSpan={5} className="center muted">
                    No leave recorded.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </Section>

        <Section title={`Documents (${data.documents.length})`}>
          <table className="table">
            <thead>
              <tr>
                <th>Document</th>
                <th>Number</th>
                <th>Expiry</th>
                <th className="num">Days left</th>
              </tr>
            </thead>
            <tbody>
              {data.documents.map((row) => (
                <tr key={row.id}>
                  <td>{DOCUMENT_TYPE_LABELS[row.doc_type as DocumentType] ?? row.doc_type}</td>
                  <td className="mono">{row.doc_number ?? '-'}</td>
                  <td>{row.expiry_date ? formatDate(row.expiry_date) : '-'}</td>
                  <td className="num">
                    {row.days_to_expiry === null || row.days_to_expiry === undefined ? (
                      '-'
                    ) : (
                      <Pill
                        value={String(row.days_to_expiry)}
                        tone={row.days_to_expiry < 0 ? 'err' : row.days_to_expiry <= 30 ? 'warn' : 'ok'}
                      />
                    )}
                  </td>
                </tr>
              ))}
              {data.documents.length === 0 ? (
                <tr>
                  <td colSpan={4} className="center muted">
                    No documents on file.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </Section>
      </div>
    </div>
  );
}

function VehicleHistoryView({ data }: { data: VehicleHistory }): React.ReactElement {
  const vehicle = data.vehicle;
  return (
    <div className="flex-col" style={{ gap: 14 }}>
      <Card
        title={
          <span className="flex" style={{ gap: 8 }}>
            <Truck size={16} /> {vehicle.vehicle_no}
          </span>
        }
      >
        <dl className="kv" style={{ gridTemplateColumns: '150px 1fr 150px 1fr' }}>
          <dt>Type</dt>
          <dd>{vehicle.vehicle_type}</dd>
          <dt>Model</dt>
          <dd>{vehicle.model ?? '-'}</dd>
          <dt>Owner</dt>
          <dd>{vehicle.owner_name ?? '-'}</dd>
          <dt>Branch</dt>
          <dd>{vehicle.branch_name ?? '-'}</dd>
          <dt>Engine no</dt>
          <dd className="mono">{vehicle.engine_no ?? '-'}</dd>
          <dt>Chassis no</dt>
          <dd className="mono">{vehicle.chassis_no ?? '-'}</dd>
          <dt>Current driver</dt>
          <dd>
            {vehicle.current_driver_name ?? 'None'}
            {vehicle.current_driver_since ? ` (since ${formatDate(vehicle.current_driver_since)})` : ''}
          </dd>
          <dt>Status</dt>
          <dd>
            <Pill value={vehicle.status} />
          </dd>
          <dt>Insurance</dt>
          <dd>{formatDate(vehicle.insurance_expiry) || '-'}</dd>
          <dt>Fitness</dt>
          <dd>{formatDate(vehicle.fitness_expiry) || '-'}</dd>
          <dt>Permit</dt>
          <dd>{formatDate(vehicle.permit_expiry) || '-'}</dd>
          <dt>PUC</dt>
          <dd>{formatDate(vehicle.puc_expiry) || '-'}</dd>
        </dl>
      </Card>

      <Section title={`Driver allocation history (${data.allocations.length})`}>
        <table className="table">
          <thead>
            <tr>
              <th>Driver</th>
              <th>Driver ID</th>
              <th>From</th>
              <th>To</th>
              <th className="num">Days</th>
            </tr>
          </thead>
          <tbody>
            {data.allocations.map((row) => (
              <tr key={row.id}>
                <td className="bold">{row.driver_name}</td>
                <td className="mono">{row.driver_code}</td>
                <td>{formatDate(row.from_date)}</td>
                <td>{row.to_date ? formatDate(row.to_date) : <span className="pill ok">running</span>}</td>
                <td className="num">{Math.max(0, Math.round(Number(row.days ?? 0)))}</td>
              </tr>
            ))}
            {data.allocations.length === 0 ? (
              <tr>
                <td colSpan={5} className="center muted">
                  This vehicle has never been allocated.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </Section>

      <Section title={`Handover / takeover transactions (${data.handovers.length})`}>
        <table className="table">
          <thead>
            <tr>
              <th>Transaction</th>
              <th>Date</th>
              <th>Old driver</th>
              <th>New driver</th>
              <th>Reason</th>
              <th>Remarks</th>
            </tr>
          </thead>
          <tbody>
            {data.handovers.map((row) => (
              <tr key={row.id}>
                <td className="mono">{row.txn_no}</td>
                <td>{formatDate(row.txn_date)}</td>
                <td>{row.old_driver_name ?? '-'}</td>
                <td>{row.new_driver_name ?? 'Returned to fleet'}</td>
                <td className="small">{String(row.reason).replace(/_/g, ' ')}</td>
                <td className="small">{row.remarks ?? '-'}</td>
              </tr>
            ))}
            {data.handovers.length === 0 ? (
              <tr>
                <td colSpan={6} className="center muted">
                  No transactions.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </Section>

      <Section title={`Fines recorded against this vehicle (${data.fines.length})`}>
        <table className="table">
          <thead>
            <tr>
              <th>Fine</th>
              <th>Date</th>
              <th>Driver</th>
              <th>Reason</th>
              <th className="num">Amount</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {data.fines.map((row) => (
              <tr key={row.id}>
                <td className="mono">{row.fine_no}</td>
                <td>{formatDate(row.fine_date)}</td>
                <td>{row.driver_name}</td>
                <td className="small">{row.reason}</td>
                <td className="num">{formatMoney(row.amount)}</td>
                <td>
                  <Pill value={row.status} />
                </td>
              </tr>
            ))}
            {data.fines.length === 0 ? (
              <tr>
                <td colSpan={6} className="center muted">
                  No fines.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </Section>
    </div>
  );
}
