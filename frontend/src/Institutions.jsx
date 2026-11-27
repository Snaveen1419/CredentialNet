import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Building2, Plus, Search, RefreshCw, ShieldCheck, Clock3,
  Ban, CheckCircle2, X, Eye, History, Landmark, AlertCircle,
  LoaderCircle, Hash, Mail, MapPin
} from "lucide-react";
import { api } from "./api";
import "./Institutions.css";

const emptyForm = {
  institution_id: "",
  institution_name: "",
  institution_type: "UNIVERSITY",
  email: "",
  address: "",
};

function StatusBadge({ status }) {
  const value = String(status || "UNKNOWN").toUpperCase();
  return <span className={`inst-status inst-status-${value.toLowerCase()}`}>
    <i />{value}
  </span>;
}

export default function Institutions() {
  const [institutions, setInstitutions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [selected, setSelected] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [statusReason, setStatusReason] = useState("");
  const [statusBusy, setStatusBusy] = useState(false);

  const loadInstitutions = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true);
    else setLoading(true);
    setError("");

    try {
      const result = await api.listInstitutions();
      setInstitutions(Array.isArray(result.institutions) ? result.institutions : []);
    } catch (err) {
      setError(err.message || "Unable to load institutions.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadInstitutions();
  }, [loadInstitutions]);

  const counts = useMemo(() => ({
    total: institutions.length,
    pending: institutions.filter(x => String(x.status).toUpperCase() === "PENDING").length,
    active: institutions.filter(x => String(x.status).toUpperCase() === "ACTIVE").length,
    suspended: institutions.filter(x => String(x.status).toUpperCase() === "SUSPENDED").length,
  }), [institutions]);

  const filtered = useMemo(() => institutions.filter(item => {
    const text = `${item.institutionId} ${item.institutionName} ${item.institutionType} ${item.email}`
      .toLowerCase();
    const matchesSearch = text.includes(search.toLowerCase());
    const matchesFilter = filter === "ALL" || String(item.status).toUpperCase() === filter;
    return matchesSearch && matchesFilter;
  }), [institutions, search, filter]);

  async function submitRegistration(event) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");

    try {
      const result = await api.registerInstitution(form);
      setNotice(result.message || "Institution registration submitted.");
      setForm(emptyForm);
      setShowForm(false);
      await loadInstitutions(true);
    } catch (err) {
      setError(err.message || "Registration failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function openDetails(id) {
    setSelected(null);
    setHistory([]);
    setHistoryOpen(false);
    setDetailLoading(true);
    setError("");

    try {
      const result = await api.getInstitution(id);
      setSelected(result.profile ? { ...result.profile, fabric: result.fabric, metadataHash: result.fabric?.metadataHash } : (result.institution || result));
    } catch (err) {
      setError(err.message || "Unable to load institution details.");
    } finally {
      setDetailLoading(false);
    }
  }

  async function changeStatus() {
    if (!selected) return;
    const current = String(selected.status || "").toUpperCase();
    const next = current === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    const reason = statusReason.trim() || (next === "ACTIVE" ? "Approved by National Admin" : "Suspended by National Admin");

    setStatusBusy(true);
    setError("");
    setNotice("");

    try {
      await api.updateInstitutionStatus(selected.institutionId, next, reason);
      const updated = await api.getInstitution(selected.institutionId);
      setSelected(updated.profile || updated.institution || updated);
      setStatusReason("");
      setNotice(`Institution status updated to ${next}.`);
      await loadInstitutions(true);
    } catch (err) {
      setError(err.message || "Status update failed.");
    } finally {
      setStatusBusy(false);
    }
  }

  async function loadHistory() {
    if (!selected) return;
    setHistoryLoading(true);
    setHistoryOpen(true);
    setError("");

    try {
      const result = await api.getInstitutionHistory(selected.institutionId);
      const entries = result.history?.history || result.history || result.records || result.events || [];
      setHistory(Array.isArray(entries) ? entries : []);
    } catch (err) {
      setError(err.message || "Unable to load blockchain history.");
    } finally {
      setHistoryLoading(false);
    }
  }

  return (
    <div className="institutions-page">
      <section className="inst-heading">
        <div>
          <div className="inst-eyebrow"><Landmark size={14}/> NETWORK DIRECTORY</div>
          <h1>Institution management</h1>
          <p>Register, review and manage trusted academic institutions across CredentialNet.</p>
        </div>
        <div className="inst-heading-actions">
          <button className="inst-secondary-btn" onClick={() => loadInstitutions(true)} disabled={refreshing}>
            <RefreshCw size={15} className={refreshing ? "inst-spin" : ""}/> Refresh
          </button>
          <button className="inst-primary-btn" onClick={() => { setShowForm(!showForm); setNotice(""); }}>
            {showForm ? <X size={16}/> : <Plus size={16}/>}
            {showForm ? "Close form" : "Register institution"}
          </button>
        </div>
      </section>

      {notice && <div className="inst-alert inst-alert-success"><CheckCircle2 size={17}/>{notice}<button onClick={() => setNotice("")}><X size={15}/></button></div>}
      {error && <div className="inst-alert inst-alert-error"><AlertCircle size={17}/>{error}<button onClick={() => setError("")}><X size={15}/></button></div>}

      <section className="inst-stats">
        <div className="inst-stat-card"><span className="inst-stat-icon blue"><Building2 size={18}/></span><div><small>Total institutions</small><strong>{counts.total}</strong><span>Registered profiles</span></div></div>
        <div className="inst-stat-card"><span className="inst-stat-icon amber"><Clock3 size={18}/></span><div><small>Pending review</small><strong>{counts.pending}</strong><span>Awaiting approval</span></div></div>
        <div className="inst-stat-card"><span className="inst-stat-icon green"><ShieldCheck size={18}/></span><div><small>Active institutions</small><strong>{counts.active}</strong><span>Approved network members</span></div></div>
        <div className="inst-stat-card"><span className="inst-stat-icon red"><Ban size={18}/></span><div><small>Suspended</small><strong>{counts.suspended}</strong><span>Access currently restricted</span></div></div>
      </section>

      {showForm && <section className="inst-panel inst-form-panel">
        <div className="inst-panel-title"><div><h2>Register a new institution</h2><p>Institution profile details are stored in PostgreSQL. A metadata proof is submitted to Fabric.</p></div></div>
        <form onSubmit={submitRegistration} className="inst-form">
          <label>Institution ID<input required minLength="3" maxLength="50" value={form.institution_id} onChange={e => setForm({...form, institution_id: e.target.value.trim()})} placeholder="e.g. INST2026001"/></label>
          <label>Institution name<input required minLength="2" maxLength="200" value={form.institution_name} onChange={e => setForm({...form, institution_name: e.target.value})} placeholder="Enter official institution name"/></label>
          <label>Institution type<select value={form.institution_type} onChange={e => setForm({...form, institution_type: e.target.value})}><option value="UNIVERSITY">University</option><option value="COLLEGE">College</option><option value="INSTITUTE">Institute</option><option value="SCHOOL">School</option></select></label>
          <label>Email address<input required type="email" maxLength="255" value={form.email} onChange={e => setForm({...form, email: e.target.value})} placeholder="admin@institution.edu"/></label>
          <label className="inst-form-wide">Registered address<textarea required minLength="5" maxLength="2000" rows="3" value={form.address} onChange={e => setForm({...form, address: e.target.value})} placeholder="Full institutional address"/></label>
          <div className="inst-form-footer"><span>New registrations enter the <b>PENDING</b> review state.</span><button className="inst-primary-btn" type="submit" disabled={submitting}>{submitting ? <LoaderCircle className="inst-spin" size={16}/> : <Plus size={16}/>} {submitting ? "Submitting..." : "Submit registration"}</button></div>
        </form>
      </section>}

      <section className="inst-panel inst-directory">
        <div className="inst-panel-title inst-directory-title">
          <div><h2>Institution directory</h2><p>Live institution profiles from the application database</p></div>
          <span className="inst-live-label"><i/> LIVE DATA</span>
        </div>
        <div className="inst-toolbar">
          <div className="inst-search"><Search size={16}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, ID, type or email"/></div>
          <div className="inst-filters">
            {["ALL", "PENDING", "ACTIVE", "SUSPENDED"].map(value => <button key={value} className={filter === value ? "selected" : ""} onClick={() => setFilter(value)}>{value === "ALL" ? "All" : value.charAt(0) + value.slice(1).toLowerCase()}</button>)}
          </div>
        </div>

        {loading ? <div className="inst-empty"><LoaderCircle className="inst-spin" size={22}/><span>Loading institution records...</span></div> :
          filtered.length === 0 ? <div className="inst-empty"><Building2 size={25}/><strong>No institutions found</strong><span>{institutions.length === 0 ? "Register your first institution to populate the network directory." : "Try changing your search or status filter."}</span></div> :
          <div className="inst-table-wrap"><table className="inst-table">
            <thead><tr><th>INSTITUTION</th><th>INSTITUTION ID</th><th>TYPE</th><th>STATUS</th><th>REGISTERED</th><th>ACTION</th></tr></thead>
            <tbody>{filtered.map(item => <tr key={item.institutionId}>
              <td><div className="inst-name-cell"><span className="inst-building-icon"><Building2 size={17}/></span><span><strong>{item.institutionName}</strong><small>{item.email || "No email available"}</small></span></div></td>
              <td className="inst-id">{item.institutionId}</td>
              <td>{item.institutionType || "—"}</td>
              <td><StatusBadge status={item.status}/></td>
              <td>{item.createdAt ? new Date(item.createdAt).toLocaleDateString("en-IN", {day:"2-digit",month:"short",year:"numeric"}) : item.registeredAt ? new Date(item.registeredAt).toLocaleDateString("en-IN") : "—"}</td>
              <td><button className="inst-view-btn" onClick={() => openDetails(item.institutionId)}><Eye size={14}/> View</button></td>
            </tr>)}</tbody>
          </table></div>}
        <div className="inst-table-footer"><span>Showing {filtered.length} of {institutions.length} institution records</span><span><ShieldCheck size={13}/> PostgreSQL directory</span></div>
      </section>

      {(detailLoading || selected) && <div className="inst-modal-backdrop" onClick={() => {setSelected(null);setDetailLoading(false);setHistoryOpen(false);}}>
        <section className="inst-detail-modal" onClick={e => e.stopPropagation()}>
          <div className="inst-detail-head"><div><span className="inst-eyebrow">INSTITUTION PROFILE</span><h2>{selected?.institutionName || "Loading profile..."}</h2></div><button className="inst-close-btn" onClick={() => {setSelected(null);setDetailLoading(false);setHistoryOpen(false);}}><X size={19}/></button></div>
          {detailLoading ? <div className="inst-empty"><LoaderCircle className="inst-spin" size={22}/>Loading institution...</div> : selected && <>
            <div className="inst-detail-status"><StatusBadge status={selected.status}/><span>{selected.institutionType || "Institution"}</span></div>
            <div className="inst-detail-grid">
              <div><small>Institution ID</small><strong><Hash size={14}/>{selected.institutionId}</strong></div>
              <div><small>Email address</small><strong><Mail size={14}/>{selected.email || "Not available"}</strong></div>
              <div className="wide"><small>Registered address</small><strong><MapPin size={14}/>{selected.address || "Not available"}</strong></div>
              <div className="wide"><small>Fabric metadata hash</small><code>{selected.metadataHash || selected.fabric?.metadataHash || "Available in Fabric response when returned"}</code></div>
              <div><small>Registered at</small><strong>{selected.createdAt ? new Date(selected.createdAt).toLocaleString("en-IN") : selected.registeredAt ? new Date(selected.registeredAt).toLocaleString("en-IN") : "Not available"}</strong></div>
              <div><small>Fabric transaction ID</small><code>{selected.fabricTxId || "Not returned by current API"}</code></div>
            </div>
            <div className="inst-detail-actions">
              <button className="inst-secondary-btn" onClick={loadHistory}><History size={15}/> Blockchain history</button>
              <input className="inst-reason-input" value={statusReason} onChange={e => setStatusReason(e.target.value)} placeholder="Reason for status change (optional)"/>
              <button className={String(selected.status).toUpperCase() === "ACTIVE" ? "inst-danger-btn" : "inst-primary-btn"} onClick={changeStatus} disabled={statusBusy || !["PENDING", "ACTIVE", "SUSPENDED"].includes(String(selected.status).toUpperCase())}>{statusBusy ? <LoaderCircle className="inst-spin" size={15}/> : String(selected.status).toUpperCase() === "ACTIVE" ? <Ban size={15}/> : <CheckCircle2 size={15}/>} {String(selected.status).toUpperCase() === "ACTIVE" ? "Suspend" : "Activate"}</button>
            </div>
            {historyOpen && <div className="inst-history">
              <h3><History size={16}/> Blockchain transaction history</h3>
              {historyLoading ? <p>Loading ledger history...</p> : history.length === 0 ? <p>No history entries returned by the API.</p> : history.map((entry, index) => <div className="inst-history-item" key={entry.txId || entry.txid || index}>
                <span className="inst-history-dot"/>
                <div><strong>{entry.status || entry.action || entry.value?.status || "Ledger event"}</strong><small>{entry.timestamp || entry.updatedAt || entry.value?.updatedAt || "Timestamp unavailable"}</small><code>{entry.txId || entry.txid || entry.transactionId || "Transaction ID unavailable"}</code></div>
              </div>)}
            </div>}
          </>}
        </section>
      </div>}
    </div>
  );
}
