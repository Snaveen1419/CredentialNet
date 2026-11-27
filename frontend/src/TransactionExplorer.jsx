import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, Blocks, Building2, CheckCircle2, Clock3, Copy,
  Database, Filter, Hash, LoaderCircle, RefreshCw, Search,
  ShieldCheck, XCircle
} from "lucide-react";
import { api } from "./api";
import "./TransactionExplorer.css";

function getHistory(result) {
  const history = result?.history?.history ?? result?.history ?? [];
  return Array.isArray(history) ? history : [];
}

function formatDate(value) {
  if (!value) return "Timestamp unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "medium",
      });
}

function shortId(value) {
  if (!value) return "Unavailable";
  return value.length > 25 ? `${value.slice(0, 12)}...${value.slice(-9)}` : value;
}

export default function TransactionExplorer() {
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [entityFilter, setEntityFilter] = useState("ALL");
  const [selected, setSelected] = useState(null);
  const [copied, setCopied] = useState("");
  const [expandedCredential, setExpandedCredential] = useState("");

  const loadTransactions = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    else setLoading(true);

    setError("");

    try {
      const [institutionResult, credentialResult] = await Promise.allSettled([
        api.listInstitutions(),
        api.listCredentials(),
      ]);

      const institutions =
        institutionResult.status === "fulfilled" &&
        Array.isArray(institutionResult.value.institutions)
          ? institutionResult.value.institutions
          : [];

      const credentials =
        credentialResult.status === "fulfilled" &&
        Array.isArray(credentialResult.value.credentials)
          ? credentialResult.value.credentials
          : [];

      const historyJobs = [
        ...institutions.map(async institution => {
          const id = institution.institutionId || institution.institution_id;
          if (!id) return [];

          const historyResponse = await api.getInstitutionHistory(id);

          return getHistory(historyResponse).map(entry => {
            const value = entry.value || {};

            return {
              entityType: "INSTITUTION",
              entityId: id,
              entityName:
                institution.institutionName ||
                institution.institution_name ||
                institution.name ||
                id,
              transactionId: entry.transactionId || entry.txId || entry.txid || "",
              status: String(value.status || "UNKNOWN").toUpperCase(),
              timestamp: entry.timestamp || value.updatedAt || value.createdAt || "",
              isDelete: Boolean(entry.isDelete),
              metadataHash: value.metadataHash || "",
              certificateHash: "",
              statusReason: value.statusReason || value.reason || "",
              value,
            };
          });
        }),

        ...credentials.map(async credential => {
          const id = credential.credentialId || credential.credential_id;
          if (!id) return [];

          const historyResponse = await api.getCredentialHistory(id);

          return getHistory(historyResponse).map(entry => {
            const value = entry.value || {};

            return {
              entityType: "CREDENTIAL",
              entityId: id,
              entityName: value.degree || credential.degree || "Academic credential",
              transactionId: entry.transactionId || entry.txId || entry.txid || "",
              status: String(value.status || "UNKNOWN").toUpperCase(),
              timestamp:
                entry.timestamp ||
                value.revokedAt ||
                value.issuedAt ||
                "",
              isDelete: Boolean(entry.isDelete),
              metadataHash: "",
              certificateHash: value.certificateHash || "",
              statusReason: value.revocationReason || "",
              value,
            };
          });
        }),
      ];

      const results = await Promise.allSettled(historyJobs);

      const failedHistories = results.filter(item => item.status === "rejected").length;
      const failedLists = [
        institutionResult,
        credentialResult,
      ].filter(item => item.status === "rejected").length;

      const records = results
        .filter(item => item.status === "fulfilled")
        .flatMap(item => item.value)
        .sort((a, b) => {
          const first = new Date(a.timestamp || 0).getTime();
          const second = new Date(b.timestamp || 0).getTime();
          return second - first;
        });

      setTransactions(records);

      const failed = failedHistories + failedLists;
      if (failed > 0) {
        setError(
          `${failed} history or list request(s) could not be loaded. Successfully retrieved records are still displayed.`
        );
      }
    } catch (err) {
      setError(err.message || "Unable to retrieve Fabric transaction history.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();

    return transactions.filter(item => {
      const matchesSearch =
        !query ||
        [
          item.transactionId,
          item.entityType,
          item.entityId,
          item.entityName,
          item.value?.studentId,
          item.value?.institutionId,
          item.value?.degree,
          item.status,
          item.statusReason,
        ].join(" ").toLowerCase().includes(query);

      const matchesFilter =
        filter === "ALL" ||
        (filter === "DELETED" && item.isDelete) ||
        (filter !== "DELETED" && item.status === filter);

      const matchesEntity =
        entityFilter === "ALL" || item.entityType === entityFilter;

      return matchesSearch && matchesFilter && matchesEntity;
    });
  }, [transactions, search, filter, entityFilter]);

  const copyValue = async (value, label) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      window.setTimeout(() => setCopied(""), 1800);
    } catch {
      setError("Clipboard access was unavailable in this browser.");
    }
  };

  const credentialGroups = useMemo(() => {
    const grouped = new Map();

    transactions
      .filter(item => item.entityType === "CREDENTIAL")
      .forEach(item => {
        if (!grouped.has(item.entityId)) {
          grouped.set(item.entityId, []);
        }
        grouped.get(item.entityId).push(item);
      });

    return Array.from(grouped.entries())
      .map(([credentialId, events]) => ({
        credentialId,
        events: [...events].sort(
          (a, b) =>
            new Date(a.timestamp || 0).getTime() -
            new Date(b.timestamp || 0).getTime()
        ),
        latestStatus: [...events].sort(
          (a, b) =>
            new Date(b.timestamp || 0).getTime() -
            new Date(a.timestamp || 0).getTime()
        )[0]?.status || "UNKNOWN",
        degree: events[0]?.value?.degree || "Academic credential",
        studentId: events[0]?.value?.studentId || "Unavailable",
        institutionId: events[0]?.value?.institutionId || "Unavailable",
      }))
      .sort((a, b) => a.credentialId.localeCompare(b.credentialId));
  }, [transactions]);

  const counts = {
    total: transactions.length,
    institutions: transactions.filter(item => item.entityType === "INSTITUTION").length,
    credentials: transactions.filter(item => item.entityType === "CREDENTIAL").length,
    revoked: transactions.filter(
      item => item.entityType === "CREDENTIAL" && item.status === "REVOKED"
    ).length,
  };

  return (
    <div className="tx-explorer">
      <div className="tx-page-heading">
        <div>
          <div className="tx-eyebrow"><Blocks size={14}/> FABRIC LEDGER</div>
          <h1>Blockchain Explorer</h1>
          <p>Explore institution and academic credential events recorded on the CredentialNet ledger.</p>
        </div>
        <button
          className="tx-refresh"
          onClick={() => loadTransactions(true)}
          disabled={refreshing || loading}
        >
          <RefreshCw size={15} className={refreshing ? "tx-spin" : ""}/>
          {refreshing ? "Refreshing..." : "Refresh ledger"}
        </button>
      </div>

      <div className="tx-network-strip">
        <span className="tx-live-dot"/>
        <strong>Fabric history source</strong>
        <span>credentialchannel</span>
        <span className="tx-strip-separator">·</span>
        <span>credentialnet chaincode</span>
        <span className="tx-strip-spacer"/>
        <span className="tx-source-label"><Database size={13}/> Live API data</span>
      </div>

      {error && <div className="tx-error"><XCircle size={16}/>{error}</div>}

      <div className="tx-stats">
        <div className="tx-stat">
          <span><Activity size={17}/> Retrieved transactions</span>
          <strong>{loading ? "..." : counts.total}</strong>
          <small>Institution and credential history entries</small>
        </div>
        <div className="tx-stat">
          <span><Building2 size={17}/> Institution events</span>
          <strong>{loading ? "..." : counts.institutions}</strong>
          <small>Retrieved institution history entries</small>
        </div>
        <div className="tx-stat">
          <span><Database size={17}/> Credential events</span>
          <strong>{loading ? "..." : counts.credentials}</strong>
          <small>Retrieved credential history entries</small>
        </div>
        <div className="tx-stat">
          <span><ShieldCheck size={17}/> Revocation events</span>
          <strong>{loading ? "..." : counts.revoked}</strong>
          <small>Credential revocations recorded</small>
        </div>
      </div>

      <section className="tx-panel">
        <div className="tx-panel-heading">
          <div>
            <h2>Ledger transactions</h2>
            <p>Institution and credential history retrieved directly from Fabric</p>
          </div>
          <span className="tx-record-count">{filtered.length} records</span>
        </div>

        <div className="tx-toolbar">
          <label className="tx-search">
            <Search size={16}/>
            <input
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="Search transaction ID, credential, institution, student..."
            />
          </label>
          <label className="tx-filter">
            <Filter size={15}/>
            <select value={filter} onChange={event => setFilter(event.target.value)}>
              <option value="ALL">All events</option>
              <option value="PENDING">Pending</option>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="VALID">Credential issued (VALID)</option>
              <option value="REVOKED">Credential revoked</option>
              <option value="DELETED">Deleted</option>
            </select>
          </label>
          <label className="tx-filter">
            <Filter size={15}/>
            <select
              value={entityFilter}
              onChange={event => setEntityFilter(event.target.value)}
            >
              <option value="ALL">All record types</option>
              <option value="INSTITUTION">Institutions</option>
              <option value="CREDENTIAL">Credentials</option>
            </select>
          </label>
        </div>

        <div className="tx-table-wrap">
          <table className="tx-table">
            <thead>
              <tr>
                <th>TRANSACTION ID</th>
                <th>LEDGER RECORD</th>
                <th>EVENT STATUS</th>
                <th>TIMESTAMP</th>
                <th>DETAILS</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan="5" className="tx-empty">
                  <LoaderCircle className="tx-spin" size={20}/> Loading Fabric history...
                </td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan="5" className="tx-empty">
                  No matching transaction history found.
                </td></tr>
              ) : filtered.map((item, index) => (
                <tr key={`${item.transactionId}-${index}`}>
                  <td>
                    <span className="tx-id">{shortId(item.transactionId)}</span>
                    <button
                      className="tx-copy"
                      title="Copy transaction ID"
                      onClick={() => copyValue(item.transactionId, `tx-${index}`)}
                    ><Copy size={13}/></button>
                  </td>
                  <td>
                    <strong className="tx-institution">{item.entityName}</strong>
                    <small>{item.entityType} · {item.entityId}</small>
                  </td>
                  <td>
                    <span className={`tx-status ${item.isDelete ? "deleted" : item.status.toLowerCase()}`}>
                      <i/>{item.isDelete ? "DELETED" : item.status}
                    </span>
                  </td>
                  <td className="tx-date">{formatDate(item.timestamp)}</td>
                  <td>
                    <button className="tx-details-button" onClick={() => setSelected(item)}>
                      View details
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="tx-panel tx-lifecycle-panel">
        <div className="tx-panel-heading">
          <div>
            <h2>Credential lifecycle</h2>
            <p>Follow issuance and revocation events from the Fabric ledger</p>
          </div>
          <span className="tx-record-count">
            {credentialGroups.length} credentials
          </span>
        </div>

        {loading ? (
          <div className="tx-lifecycle-empty">
            <LoaderCircle size={17} className="tx-spin" />
            Loading credential histories...
          </div>
        ) : credentialGroups.length === 0 ? (
          <div className="tx-lifecycle-empty">
            No credential history is currently available.
          </div>
        ) : (
          <div className="tx-lifecycle-list">
            {credentialGroups.map(group => {
              const expanded = expandedCredential === group.credentialId;

              return (
                <article className="tx-lifecycle-card" key={group.credentialId}>
                  <button
                    type="button"
                    className="tx-lifecycle-toggle"
                    onClick={() =>
                      setExpandedCredential(
                        expanded ? "" : group.credentialId
                      )
                    }
                    aria-expanded={expanded}
                  >
                    <span className="tx-lifecycle-main">
                      <strong>{group.degree}</strong>
                      <small>
                        {group.credentialId} · Student {group.studentId}
                      </small>
                    </span>
                    <span className={`tx-status ${group.latestStatus.toLowerCase()}`}>
                      <i />{group.latestStatus}
                    </span>
                    <span className="tx-lifecycle-count">
                      {group.events.length} events
                    </span>
                    <span className="tx-lifecycle-chevron">
                      {expanded ? "−" : "+"}
                    </span>
                  </button>

                  {expanded && (
                    <div className="tx-lifecycle-events">
                      {group.events.map((event, index) => {
                        const issued = event.status === "VALID";
                        const revoked = event.status === "REVOKED";
                        const eventLabel = issued
                          ? "Credential issued"
                          : revoked
                            ? "Credential revoked"
                            : `Credential status: ${event.status}`;

                        return (
                          <div
                            className="tx-lifecycle-event"
                            key={`${event.transactionId}-${index}`}
                          >
                            <div className={`tx-lifecycle-marker ${
                              revoked ? "revoked" : issued ? "issued" : ""
                            }`} />
                            <div className="tx-lifecycle-event-content">
                              <div className="tx-lifecycle-event-heading">
                                <strong>{eventLabel}</strong>
                                <span className={`tx-status ${
                                  event.isDelete ? "deleted" : event.status.toLowerCase()
                                }`}>
                                  <i />{event.isDelete ? "DELETED" : event.status}
                                </span>
                              </div>

                              <small>{formatDate(event.timestamp)}</small>

                              <div className="tx-lifecycle-txid">
                                <span>{event.transactionId || "Transaction ID unavailable"}</span>
                                {event.transactionId && (
                                  <button
                                    type="button"
                                    onClick={() => copyValue(
                                      event.transactionId,
                                      `lifecycle-${group.credentialId}-${index}`
                                    )}
                                  >
                                    <Copy size={12} />
                                    {copied === `lifecycle-${group.credentialId}-${index}`
                                      ? "Copied"
                                      : "Copy ID"}
                                  </button>
                                )}
                              </div>

                              {event.statusReason && (
                                <p className="tx-lifecycle-reason">
                                  Reason: {event.statusReason}
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <div className="tx-footnote">
        <ShieldCheck size={15}/>
        History entries are retrieved from the Fabric chaincode history API. Block number
        and transaction validation code are not currently exposed by this API.
      </div>

      {selected && (
        <div className="tx-modal-backdrop" onClick={() => setSelected(null)}>
          <section className="tx-detail-panel" onClick={event => event.stopPropagation()}>
            <div className="tx-detail-heading">
              <div><span>TRANSACTION RECORD</span><h2>Ledger details</h2></div>
              <button onClick={() => setSelected(null)} aria-label="Close details">×</button>
            </div>

            <div className="tx-detail-status">
              <span className={`tx-status ${selected.isDelete ? "deleted" : selected.status.toLowerCase()}`}>
                <i/>{selected.isDelete ? "DELETED" : selected.status}
              </span>
              <span>Fabric history entry</span>
            </div>

            <div className="tx-detail-field">
              <label>Transaction ID</label>
              <div className="tx-detail-value tx-break">
                {selected.transactionId || "Not returned by API"}
                {selected.transactionId && (
                  <button onClick={() => copyValue(selected.transactionId, "detail-tx")}>
                    <Copy size={14}/> {copied === "detail-tx" ? "Copied" : "Copy"}
                  </button>
                )}
              </div>
            </div>

            <div className="tx-detail-field">
              <label>{selected.entityType === "CREDENTIAL" ? "Academic credential" : "Institution"}</label>
              <strong>{selected.entityName}</strong>
              <small>{selected.entityType} · {selected.entityId}</small>
            </div>

            <div className="tx-detail-field">
              <label>Recorded timestamp</label>
              <strong>{formatDate(selected.timestamp)}</strong>
            </div>

            <div className="tx-detail-field">
              <label>{selected.entityType === "CREDENTIAL" ? "Certificate SHA-256 hash" : "Institution metadata hash"}</label>
              <div className="tx-detail-value tx-break">
                {(selected.certificateHash || selected.metadataHash) || "Not present in this history entry"}
                {(selected.certificateHash || selected.metadataHash) && (
                  <button
                    onClick={() => copyValue(
                      selected.certificateHash || selected.metadataHash,
                      "detail-hash"
                    )}
                  >
                    <Copy size={14}/> {copied === "detail-hash" ? "Copied" : "Copy"}
                  </button>
                )}
              </div>
            </div>

            {selected.statusReason && (
              <div className="tx-detail-field">
                <label>Status reason</label>
                <strong>{selected.statusReason}</strong>
              </div>
            )}

            <div className="tx-detail-field">
              <label>Ledger value returned by API</label>
              <pre>{JSON.stringify(selected.value, null, 2)}</pre>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
