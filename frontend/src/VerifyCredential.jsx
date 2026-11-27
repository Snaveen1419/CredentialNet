import { useState } from "react";
import {
  ShieldCheck, ShieldAlert, UploadCloud, FileText,
  Loader2, Search, CheckCircle2, XCircle, AlertCircle
} from "lucide-react";
import { api } from "./api";
import "./VerifyCredential.css";

export default function VerifyCredential() {
  const [credentialId, setCredentialId] = useState("");
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  function chooseFile(selected) {
    if (!selected) return;

    if (selected.size > 10 * 1024 * 1024) {
      setError("File size must not exceed 10 MB.");
      return;
    }

    if (selected.size === 0) {
      setError("The selected file is empty.");
      return;
    }

    setFile(selected);
    setError("");
    setResult(null);
  }

  async function handleVerify(event) {
    event.preventDefault();
    setError("");
    setResult(null);

    if (!file) {
      setError("Please upload the certificate you want to verify.");
      return;
    }

    setLoading(true);

    try {
      const payload = new FormData();
      payload.append("credential_id", credentialId.trim());
      payload.append("certificate", file);

      const response = await api.verifyCredential(payload);
      const verification = response.verification || response;

      setResult({
        ...verification,
        certificateHash: response.certificateHash || verification.certificateHash,
        filename: response.filename || file.name,
      });
    } catch (err) {
      setError(err.message || "Verification request failed.");
    } finally {
      setLoading(false);
    }
  }

  const verified = result?.verified === true;

  return (
    <div className="verify-page">
      <div className="verify-heading">
        <div>
          <div className="verify-eyebrow">CREDENTIAL SECURITY / AUTHENTICITY CHECK</div>
          <h2>Verify an academic credential</h2>
          <p>Check whether an academic certificate matches the record stored on Hyperledger Fabric.</p>
        </div>
        <div className="verify-heading-icon"><ShieldCheck size={26}/></div>
      </div>

      <div className="verify-info-banner">
        <ShieldCheck size={21}/>
        <div>
          <strong>Blockchain-backed verification</strong>
          <p>The uploaded document is fingerprinted using SHA-256 and compared with the credential record on the ledger.</p>
        </div>
      </div>

      <form className="verify-form panel" onSubmit={handleVerify}>
        <div className="verify-section-title">
          <div className="verify-section-icon"><Search size={19}/></div>
          <div>
            <h3>Verification details</h3>
            <p>Enter the credential ID and upload the certificate to be checked.</p>
          </div>
        </div>

        <label className="verify-field">
          <span>Credential ID <b>*</b></span>
          <input
            value={credentialId}
            onChange={event => {
              setCredentialId(event.target.value);
              setResult(null);
              setError("");
            }}
            placeholder="e.g. CRED20261104002"
            required
          />
        </label>

        <div className="verify-upload-heading">
          <span>Certificate document <b>*</b></span>
          <small>Maximum file size: 10 MB</small>
        </div>

        <label className={`verify-dropzone ${file ? "has-file" : ""}`}>
          <input
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.txt"
            onChange={event => chooseFile(event.target.files?.[0])}
          />
          {file ? (
            <>
              <FileText size={29}/>
              <strong>{file.name}</strong>
              <span>{(file.size / 1024).toFixed(1)} KB · Ready for verification</span>
              <button
                type="button"
                className="verify-remove"
                onClick={event => {
                  event.preventDefault();
                  setFile(null);
                  setResult(null);
                }}
              >
                Remove file
              </button>
            </>
          ) : (
            <>
              <UploadCloud size={30}/>
              <strong>Drop the certificate here or browse files</strong>
              <span>PDF, PNG, JPG or TXT</span>
            </>
          )}
        </label>

        {error && (
          <div className="verify-error">
            <AlertCircle size={17}/>
            {error}
          </div>
        )}

        <div className="verify-actions">
          <span><b>*</b> Required fields</span>
          <button className="verify-submit" type="submit" disabled={loading}>
            {loading ? (
              <><Loader2 className="verify-spin" size={17}/> Checking ledger...</>
            ) : (
              <><ShieldCheck size={17}/> Verify against blockchain</>
            )}
          </button>
        </div>
      </form>

      {result && (
        <section className={`verify-result ${verified ? "verified" : "rejected"}`}>
          <div className="verify-result-icon">
            {verified ? <CheckCircle2 size={35}/> : <XCircle size={35}/>}
          </div>
          <div className="verify-result-label">
            {verified ? "AUTHENTICITY CONFIRMED" : "VERIFICATION FAILED"}
          </div>
          <h2>{verified ? "Credential verified successfully" : "Credential could not be verified"}</h2>
          <p className="verify-result-description">
            {verified
              ? "The uploaded certificate matches the valid credential record on the blockchain."
              : "The uploaded certificate did not pass the blockchain verification check."}
          </p>

          <div className="verify-result-details">
            <div>
              <span>Credential ID</span>
              <strong>{result.credentialId || credentialId}</strong>
            </div>
            <div>
              <span>Verification status</span>
              <strong className={verified ? "verify-valid" : "verify-invalid"}>
                {result.status || (verified ? "VALID" : "INVALID")}
              </strong>
            </div>
            <div>
              <span>Verification reason</span>
              <strong>{result.reason || "Not provided by API"}</strong>
            </div>
            {result.certificateHash && (
              <div className="verify-hash">
                <span>Uploaded certificate SHA-256</span>
                <code>{result.certificateHash}</code>
              </div>
            )}
          </div>

          <div className="verify-result-note">
            {verified ? <ShieldCheck size={19}/> : <ShieldAlert size={19}/>}
            <span>
              {verified
                ? "The document fingerprint matched the stored credential and its status is valid."
                : "A failed verification does not by itself prove fraud. Check the credential ID, uploaded file and ledger status."}
            </span>
          </div>
        </section>
      )}
    </div>
  );
}
