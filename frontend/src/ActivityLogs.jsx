import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, RefreshCw, Search, ShieldCheck, FilePlus2,
  Clock3, Hash, X, Copy, AlertCircle, QrCode, Database
} from "lucide-react";
import { api } from "./api";
import "./ActivityLogs.css";

function formatDate(value) {
  if (!value) return "Timestamp unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Timestamp unavailable";

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function fabricEventDetails(entry) {
  const value = entry.value || {};

  if (
    value.revocationReason ||
    String(value.status).toUpperCase() === "REVOKED"
  ) {
    return {
      type: "CREDENTIAL_REVOKED",
      title: "Credential revoked",
      description:
        value.revocationReason ||
        "Credential status changed to revoked on the blockchain.",
    };
  }

  if (String(value.status).toUpperCase() === "VALID") {
    return {
      type: "ISSUED",
      title: "Credential issued",
      description: "Academic credential recorded on the blockchain.",
    };
  }

  return {
    type: "UPDATED",
    title: "Credential updated",
    description: `Ledger status: ${value.status || "Unknown"}`,
  };
}

function normalizeApplicationEvent(entry) {
  const descriptions = {
    CREDENTIAL_ISSUED: {
      type: "ISSUED",
      title: "Credential issued",
    },
    QR_GENERATED: {
      type: "QR_GENERATED",
      title: "Verification QR generated",
    },
    QR_REVOKED: {
      type: "QR_REVOKED",
      title: "Verification QR revoked",
    },
    CREDENTIAL_REVOKED: {
      type: "CREDENTIAL_REVOKED",
      title: "Credential revoked",
    },
  };

  const mapped = descriptions[entry.eventType] || {
    type: "UPDATED",
    title: entry.eventType || "Application event",
  };

  return {
    id: `app-${entry.id}`,
    source: "APPLICATION_AUDIT",
    credentialId: entry.credentialId,
    institutionId: entry.institutionId,
    actorUserId: entry.actorUserId,
    actorRole: entry.actorRole,
    transactionId: entry.transactionId,
    timestamp: entry.timestamp,
    description: entry.description || mapped.title,
    auditDetails: entry.details || {},
    details: {
      ...mapped,
      description: entry.description || mapped.title,
    },
    value: null,
    isDelete: false,
  };
}

function normalizeFabricEvent(entry, credentialId) {
  return {
    ...entry,
    id: `fabric-${credentialId}-${entry.transactionId || entry.timestamp || Math.random()}`,
    source: "FABRIC_LEDGER",
    credentialId,
    details: fabricEventDetails(entry),
  };
}

function eventIcon(type) {
  if (type === "QR_GENERATED") return <QrCode size={18} />;
  if (type === "QR_REVOKED" || type === "CREDENTIAL_REVOKED") {
    return <ShieldCheck size={18} />;
  }
  if (type === "ISSUED") return <FilePlus2 size={18} />;
  return <Database size={18} />;
}

function eventClass(type) {
  if (type === "CREDENTIAL_REVOKED" || type === "QR_REVOKED") {
    return "revoked";
  }
  if (type === "QR_GENERATED") return "qr";
  if (type === "ISSUED") return "issued";
  return "updated";
}

function sourceLabel(source) {
  return source === "APPLICATION_AUDIT"
    ? "APPLICATION AUDIT"
    : "FABRIC LEDGER";
}

export default function ActivityLogs() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [selected, setSelected] = useState(null);

  const loadHistory = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    setError("");

    try {
      const [registryResult, auditResult] = await Promise.allSettled([
        api.listCredentials(),
        api.listAuditLogs(),
      ]);

      const combined = [];
      const problems = [];

      if (registryResult.status === "fulfilled") {
        const credentials = Array.isArray(registryResult.value?.credentials)
          ? registryResult.value.credentials
          : [];

        const historyResults = await Promise.allSettled(
          credentials.map((credential) =>
            api.getCredentialHistory(credential.credentialId)
          )
        );

        historyResults.forEach((result) => {
          if (result.status !== "fulfilled") {
            problems.push("Some Fabric credential histories could not be retrieved.");
            return;
          }

          const historyData = result.value?.history;
          const history = Array.isArray(historyData?.history)
            ? historyData.history
            : [];

          history.forEach((entry) => {
            combined.push(
              normalizeFabricEvent(entry, historyData.credentialId)
            );
          });
        });
      } else {
        problems.push("Fabric credential history could not be retrieved.");
      }

      if (auditResult.status === "fulfilled") {
        const auditRows = Array.isArray(auditResult.value?.auditLogs)
          ? auditResult.value.auditLogs
          : Array.isArray(auditResult.value?.logs)
            ? auditResult.value.logs
            : [];

        auditRows.forEach((entry) => {
          combined.push(normalizeApplicationEvent(entry));
        });
      } else {
        problems.push(
          "Application audit records could not be retrieved. Check your administrator access."
        );
      }

      combined.sort(
        (a, b) =>
          new Date(b.timestamp || 0).getTime() -
          new Date(a.timestamp || 0).getTime()
      );

      setEvents(combined);
      if (problems.length) setError([...new Set(problems)].join(" "));
    } catch (err) {
      setError(err.message || "Unable to load activity records.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const filteredEvents = useMemo(() => {
    const term = search.trim().toLowerCase();

    return events.filter((event) => {
      const type = event.details.type;
      const matchesFilter = filter === "ALL" || type === filter;

      const value = event.value || {};
      const searchable = [
        event.credentialId,
        event.transactionId,
        event.institutionId,
        event.actorRole,
        event.details.title,
        event.description,
        value.studentId,
        value.degree,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return matchesFilter && searchable.includes(term);
    });
  }, [events, search, filter]);

  const issuedCount = events.filter(
    (event) => event.details.type === "ISSUED"
  ).length;

  const credentialRevokedCount = events.filter(
    (event) => event.details.type === "CREDENTIAL_REVOKED"
  ).length;

  const qrActionCount = events.filter((event) =>
    ["QR_GENERATED", "QR_REVOKED"].includes(event.details.type)
  ).length;

  async function copyTransactionId(id) {
    if (!id) return;

    try {
      await navigator.clipboard.writeText(id);
    } catch {
      setError("Could not copy the transaction ID. Please copy it manually.");
    }
  }

  return (
    <section className="audit-page">
      <div className="audit-heading">
        <div>
          <div className="audit-eyebrow">BLOCKCHAIN TRANSPARENCY & SECURITY</div>
          <h1>Activity Logs</h1>
          <p>
            A combined timeline of blockchain credential history and
            application security events.
          </p>
        </div>

        <button
          className="audit-refresh"
          onClick={() => loadHistory(true)}
          disabled={loading || refreshing}
        >
          <RefreshCw size={16} className={refreshing ? "audit-spin" : ""} />
          Refresh records
        </button>
      </div>

      <div className="audit-stats">
        <div className="audit-stat">
          <span className="audit-stat-icon blue"><Activity size={18} /></span>
          <div>
            <small>Total events</small>
            <strong>{events.length}</strong>
          </div>
        </div>

        <div className="audit-stat">
          <span className="audit-stat-icon green"><FilePlus2 size={18} /></span>
          <div>
            <small>Credential issuances</small>
            <strong>{issuedCount}</strong>
          </div>
        </div>

        <div className="audit-stat">
          <span className="audit-stat-icon red"><ShieldCheck size={18} /></span>
          <div>
            <small>Credential revocations</small>
            <strong>{credentialRevokedCount}</strong>
          </div>
        </div>

        <div className="audit-stat">
          <span className="audit-stat-icon purple"><QrCode size={18} /></span>
          <div>
            <small>QR actions</small>
            <strong>{qrActionCount}</strong>
          </div>
        </div>
      </div>

      <div className="audit-source-summary">
        <span><Database size={14} /> Fabric ledger: blockchain transactions</span>
        <span><Activity size={14} /> Application audit: user and QR actions</span>
      </div>

      <div className="audit-panel">
        <div className="audit-toolbar">
          <div>
            <h2>Combined event timeline</h2>
            <p>Fabric and application events, newest first</p>
          </div>

          <div className="audit-controls">
            <label className="audit-search">
              <Search size={16} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search credential, transaction, role..."
              />
            </label>

            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              aria-label="Filter activity type"
            >
              <option value="ALL">All events</option>
              <option value="ISSUED">Credential issued</option>
              <option value="CREDENTIAL_REVOKED">Credential revoked</option>
              <option value="QR_GENERATED">QR generated</option>
              <option value="QR_REVOKED">QR revoked</option>
              <option value="UPDATED">Other updates</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="audit-error">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="audit-empty">
            <RefreshCw size={22} className="audit-spin" />
            <strong>Loading activity records...</strong>
            <span>Retrieving Fabric history and application audit events.</span>
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="audit-empty">
            <Activity size={25} />
            <strong>No matching activity events</strong>
            <span>
              {events.length === 0
                ? "No activity records were returned by the available sources."
                : "Try changing your search or event filter."}
            </span>
          </div>
        ) : (
          <div className="audit-timeline">
            {filteredEvents.map((event) => {
              const type = event.details.type;
              const style = eventClass(type);

              return (
                <button
                  className="audit-event"
                  key={event.id}
                  onClick={() => setSelected(event)}
                >
                  <span className={`audit-event-icon ${style}`}>
                    {eventIcon(type)}
                  </span>

                  <span className="audit-event-main">
                    <span className="audit-event-top">
                      <strong>{event.details.title}</strong>
                      <span className={`audit-tag tag-${style}`}>
                        {type.replaceAll("_", " ")}
                      </span>
                    </span>

                    <span className="audit-event-id">
                      {event.credentialId || "Credential ID unavailable"}
                    </span>

                    <span className="audit-event-meta">
                      {event.source === "APPLICATION_AUDIT"
                        ? event.description
                        : (event.value?.degree || "Academic credential")}
                      {event.institutionId
                        ? ` · ${event.institutionId}`
                        : event.value?.institutionId
                          ? ` · ${event.value.institutionId}`
                          : ""}
                    </span>

                    <span className="audit-event-source">
                      {sourceLabel(event.source)}
                      {event.actorRole ? ` · Actor: ${event.actorRole}` : ""}
                    </span>

                    {event.transactionId && (
                      <span className="audit-event-tx">
                        <Hash size={12} />
                        {event.transactionId}
                      </span>
                    )}
                  </span>

                  <span className="audit-event-date">
                    <Clock3 size={13} />
                    {formatDate(event.timestamp)}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="audit-panel-footer">
          Showing {filteredEvents.length} of {events.length} combined events
          <span>Sources: Hyperledger Fabric + Application audit</span>
        </div>
      </div>

      {selected && (
        <div
          className="audit-modal-backdrop"
          onClick={() => setSelected(null)}
        >
          <div
            className="audit-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Activity event details"
          >
            <div className="audit-modal-heading">
              <div>
                <small>
                  {selected.source === "APPLICATION_AUDIT"
                    ? "APPLICATION AUDIT DETAILS"
                    : "FABRIC LEDGER DETAILS"}
                </small>
                <h2>{selected.details.title}</h2>
              </div>
              <button
                onClick={() => setSelected(null)}
                aria-label="Close details"
              >
                <X size={19} />
              </button>
            </div>

            <div className="audit-detail-list">
              <div>
                <span>Event type</span>
                <strong>{selected.details.type.replaceAll("_", " ")}</strong>
              </div>
              <div>
                <span>Event source</span>
                <strong>{sourceLabel(selected.source)}</strong>
              </div>
              <div>
                <span>Credential ID</span>
                <strong>{selected.credentialId || "Unavailable"}</strong>
              </div>
              <div>
                <span>Institution</span>
                <strong>
                  {selected.institutionId ||
                    selected.value?.institutionId ||
                    "Unavailable"}
                </strong>
              </div>
              <div>
                <span>Actor role</span>
                <strong>{selected.actorRole || "Not recorded"}</strong>
              </div>
              <div>
                <span>Actor user ID</span>
                <strong>{selected.actorUserId || "Not recorded"}</strong>
              </div>
              <div>
                <span>Description</span>
                <strong>
                  {selected.description ||
                    selected.details.description ||
                    "No description available"}
                </strong>
              </div>

              {selected.source === "FABRIC_LEDGER" && (
                <>
                  <div>
                    <span>Student ID</span>
                    <strong>{selected.value?.studentId || "Unavailable"}</strong>
                  </div>
                  <div>
                    <span>Degree</span>
                    <strong>{selected.value?.degree || "Unavailable"}</strong>
                  </div>
                  <div>
                    <span>Graduation year</span>
                    <strong>
                      {selected.value?.graduationYear || "Unavailable"}
                    </strong>
                  </div>
                  <div>
                    <span>Ledger deletion</span>
                    <strong>{selected.isDelete ? "Yes" : "No"}</strong>
                  </div>
                  {selected.value?.revocationReason && (
                    <div>
                      <span>Revocation reason</span>
                      <strong>{selected.value.revocationReason}</strong>
                    </div>
                  )}
                </>
              )}

              {selected.source === "APPLICATION_AUDIT" &&
                selected.auditDetails?.expiresAt && (
                  <div>
                    <span>QR expiry</span>
                    <strong>{formatDate(selected.auditDetails.expiresAt)}</strong>
                  </div>
                )}

              <div>
                <span>Event timestamp</span>
                <strong>{formatDate(selected.timestamp)}</strong>
              </div>
            </div>

            {selected.transactionId && (
              <div className="audit-transaction">
                <span>TRANSACTION ID</span>
                <code>{selected.transactionId}</code>
                <button
                  onClick={() => copyTransactionId(selected.transactionId)}
                >
                  <Copy size={14} /> Copy transaction ID
                </button>
              </div>
            )}

            <p className="audit-modal-note">
              {selected.source === "APPLICATION_AUDIT"
                ? "This event was recorded by the CredentialNet application. Sensitive QR tokens and certificate contents are not displayed."
                : "This event was retrieved from the credential's Hyperledger Fabric ledger history. Certificate file contents are not displayed here."}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
