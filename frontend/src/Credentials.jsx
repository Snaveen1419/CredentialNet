import { useEffect, useMemo, useState } from "react";
import {
  Search, RefreshCw, Eye, Ban, Award, X,
  QrCode, Download, ExternalLink, Loader2, ShieldCheck
} from "lucide-react";
import { api } from "./api";
import "./Credentials.css";

export default function Credentials() {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [selected, setSelected] = useState(null);

  const [qrResult, setQrResult] = useState(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState("");
  const [qrRevoking, setQrRevoking] = useState(false);

  async function loadRecords() {
    try {
      setLoading(true);
      const result = await api.listCredentials();

      if (!Array.isArray(result.credentials)) {
        throw new Error("Invalid registry response");
      }

      setRecords(result.credentials);
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRecords();
  }, []);

  const filtered = useMemo(() => {
    return records.filter((item) => {
      const values = [
        item.credentialId,
        item.studentId,
        item.institutionId,
        item.degree,
        item.graduationYear,
      ];

      const matchesSearch = values.some((value) =>
        String(value || "").toLowerCase().includes(search.toLowerCase())
      );

      return matchesSearch &&
        (filter === "ALL" || item.status === filter);
    });
  }, [records, search, filter]);

  const valid = records.filter((r) => r.status === "VALID").length;
  const revoked = records.filter((r) => r.status === "REVOKED").length;

  function openDetails(item) {
    setSelected(item);
    setQrResult(null);
    setQrError("");
  }

  async function generateQR() {
    if (!selected?.credentialId || selected.status !== "VALID") return;

    setQrLoading(true);
    setQrError("");

    try {
      const result = await api.createCredentialQR(selected.credentialId);
      setQrResult(result);
    } catch (err) {
      setQrError(err.message || "Unable to generate QR code.");
    } finally {
      setQrLoading(false);
    }
  }

  async function revokeQR() {
    if (!selected?.credentialId || !qrResult) return;

    const confirmed = window.confirm(
      `Disable the QR verification code for ${selected.credentialId}? The academic credential will remain valid.`
    );

    if (!confirmed) return;

    setQrRevoking(true);
    setQrError("");

    try {
      await api.revokeCredentialQR(selected.credentialId);
      setQrResult(null);
      window.alert("QR verification code revoked. The academic credential remains valid.");
    } catch (err) {
      setQrError(err.message || "Unable to revoke QR code.");
    } finally {
      setQrRevoking(false);
    }
  }

  async function revokeCredential(item) {
    if (item.status !== "VALID") return;

    const reason = window.prompt("Enter the revocation reason:");
    if (!reason || !reason.trim()) return;

    if (!window.confirm(`Revoke ${item.credentialId}? This cannot be undone.`)) {
      return;
    }

    try {
      await api.revokeCredential(item.credentialId, reason.trim());
      setSelected(null);
      setQrResult(null);
      await loadRecords();
      window.alert("Credential revoked successfully.");
    } catch (err) {
      window.alert(err.message);
    }
  }

  function formatDate(value) {
    if (!value) return "Not available";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
  }

  return (
    <section className="registry-page">
      <div className="registry-heading">
        <div>
          <div className="eyebrow">BLOCKCHAIN RECORD MANAGEMENT</div>
          <h1>Credentials Registry</h1>
          <p>Academic credentials retrieved directly from Hyperledger Fabric.</p>
        </div>

        <button className="registry-refresh" onClick={loadRecords}>
          <RefreshCw size={16} /> Refresh
        </button>
      </div>

      <div className="registry-stats">
        <div className="registry-stat">
          <Award />
          <span>Total credentials</span>
          <strong>{records.length}</strong>
        </div>

        <div className="registry-stat">
          <Award />
          <span>Valid credentials</span>
          <strong>{valid}</strong>
        </div>

        <div className="registry-stat">
          <Ban />
          <span>Revoked credentials</span>
          <strong>{revoked}</strong>
        </div>
      </div>

      <div className="registry-panel">
        <div className="registry-toolbar">
          <div>
            <h2>All credentials</h2>
            <p>Live records from the blockchain ledger</p>
          </div>

          <div className="registry-controls">
            <div className="registry-search">
              <Search size={16} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search credentials..."
              />
            </div>

            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="ALL">All statuses</option>
              <option value="VALID">Valid</option>
              <option value="REVOKED">Revoked</option>
            </select>
          </div>
        </div>

        {loading && <div className="registry-message">Loading records...</div>}

        {error && (
          <div className="registry-error">
            {error}
            <button onClick={loadRecords}>Retry</button>
          </div>
        )}

        {!loading && !error && filtered.length === 0 && (
          <div className="registry-message">No matching credentials found.</div>
        )}

        {!loading && !error && filtered.length > 0 && (
          <div className="registry-table-scroll">
            <table className="registry-table">
              <thead>
                <tr>
                  <th>CREDENTIAL ID</th>
                  <th>STUDENT ID</th>
                  <th>DEGREE</th>
                  <th>YEAR</th>
                  <th>STATUS</th>
                  <th>ACTION</th>
                </tr>
              </thead>

              <tbody>
                {filtered.map((item) => (
                  <tr key={item.credentialId}>
                    <td className="registry-id">{item.credentialId}</td>
                    <td>{item.studentId}</td>
                    <td>{item.degree}</td>
                    <td>{item.graduationYear}</td>
                    <td>
                      <span className={`registry-status ${
                        item.status === "VALID" ? "valid" : "revoked"
                      }`}>
                        {item.status}
                      </span>
                    </td>
                    <td>
                      <button
                        className="registry-view"
                        onClick={() => openDetails(item)}
                      >
                        <Eye size={14} /> Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="registry-footer">
          Showing {filtered.length} of {records.length} records
        </div>
      </div>

      {selected && (
        <div
          className="registry-overlay"
          onClick={() => {
            setSelected(null);
            setQrResult(null);
            setQrError("");
          }}
        >
          <div className="registry-modal" onClick={(e) => e.stopPropagation()}>
            <div className="registry-modal-heading">
              <h2>{selected.credentialId}</h2>
              <button
                onClick={() => {
                  setSelected(null);
                  setQrResult(null);
                  setQrError("");
                }}
              >
                <X />
              </button>
            </div>

            <div className="registry-details">
              <p><span>Student ID</span><strong>{selected.studentId}</strong></p>
              <p><span>Institution ID</span><strong>{selected.institutionId}</strong></p>
              <p><span>Degree</span><strong>{selected.degree}</strong></p>
              <p><span>Graduation year</span><strong>{selected.graduationYear}</strong></p>
              <p><span>Status</span><strong>{selected.status}</strong></p>
              <p><span>Issued at</span><strong>{formatDate(selected.issuedAt)}</strong></p>
              <p><span>Certificate SHA-256</span><code>{selected.certificateHash}</code></p>

              {selected.revokedAt && (
                <p><span>Revoked at</span><strong>{formatDate(selected.revokedAt)}</strong></p>
              )}

              {selected.revocationReason && (
                <p><span>Revocation reason</span><strong>{selected.revocationReason}</strong></p>
              )}
            </div>

            {selected.status === "VALID" && (
              <section className="registry-qr-panel">
                <div className="registry-qr-heading">
                  <QrCode size={22} />
                  <div>
                    <h3>Public QR verification</h3>
                    <p>Allow anyone to verify this credential without signing in.</p>
                  </div>
                </div>

                {qrResult ? (
                  <div className="registry-qr-generated">
                    <img
                      src={qrResult.qrImage}
                      alt="Public credential verification QR code"
                    />

                    <div className="registry-qr-success">
                      <ShieldCheck size={16} />
                      Secure QR generated
                    </div>

                    <p>
                      Expires: {qrResult.expiresAt
                        ? formatDate(qrResult.expiresAt)
                        : "Not specified"}
                    </p>

                    <div className="registry-qr-actions">
                      <a
                        href={qrResult.qrImage}
                        download={`${selected.credentialId}-verification-qr.png`}
                      >
                        <Download size={15} /> Download PNG
                      </a>

                      <a
                        href={qrResult.verificationUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <ExternalLink size={15} /> Open verification
                      </a>
                    </div>

                    <button
                      className="registry-qr-regenerate"
                      onClick={() => {
                        if (window.confirm(
                          "Regenerating creates a new QR token and invalidates the previous QR code. Continue?"
                        )) {
                          generateQR();
                        }
                      }}
                      disabled={qrLoading || qrRevoking}
                    >
                      {qrLoading
                        ? "Generating..."
                        : "Regenerate QR"}
                    </button>

                    <button
                      className="registry-qr-revoke"
                      onClick={revokeQR}
                      disabled={qrRevoking || qrLoading}
                    >
                      {qrRevoking
                        ? "Revoking QR..."
                        : "Revoke QR only"}
                    </button>
                  </div>
                ) : (
                  <button
                    className="registry-qr-generate"
                    onClick={generateQR}
                    disabled={qrLoading}
                  >
                    {qrLoading
                      ? <><Loader2 className="spin" size={16} /> Generating secure QR...</>
                      : <><QrCode size={16} /> Generate secure QR</>}
                  </button>
                )}

                {qrError && (
                  <div className="registry-qr-error">{qrError}</div>
                )}

                <p className="registry-qr-note">
                  Revoking a QR code does not revoke the academic credential.
                  Regenerating it invalidates the previous QR token.
                </p>
              </section>
            )}

            {selected.status === "VALID" && (
              <button
                className="registry-revoke"
                onClick={() => revokeCredential(selected)}
              >
                <Ban size={15} /> Revoke credential
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
