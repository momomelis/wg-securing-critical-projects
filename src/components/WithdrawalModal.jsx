import { useState } from 'react';

const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

const validateSolanaAddress = (addr) => /^[1-9A-HJ-NP-Z]{43,44}$/.test(addr);
const estimateGasFee = () => 0.05;

function WithdrawalModal({ isOpen, onClose, mode = 'community', walletBalance, artistShare }) {
  const [step, setStep] = useState('amount');
  const [amount, setAmount] = useState('');
  const [recipient, setRecipient] = useState('');
  const [txHash, setTxHash] = useState(null);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const balance = mode === 'artist' ? artistShare : walletBalance;
  const gasFee = estimateGasFee();
  const netReceive = Math.max(0, parseFloat(amount || 0) - gasFee).toFixed(2);
  const addressValid = validateSolanaAddress(recipient);

  const presets =
    mode === 'artist'
      ? [
          { label: 'Withdraw All', pct: 1 },
          { label: '50%', pct: 0.5 },
        ]
      : [
          { label: '25%', pct: 0.25 },
          { label: '50%', pct: 0.5 },
          { label: '75%', pct: 0.75 },
          { label: '100%', pct: 1 },
        ];

  const reset = () => {
    setStep('amount');
    setAmount('');
    setRecipient('');
    setTxHash(null);
    setError('');
    setIsSubmitting(false);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleAmountNext = () => {
    const num = parseFloat(amount);
    if (!num || num <= 0) return setError('Enter a valid amount.');
    if (num > balance) return setError(`Amount exceeds available balance ($${balance}).`);
    setError('');
    setStep('address');
  };

  const handleAddressNext = () => {
    if (!addressValid) return setError('Enter a valid Solana address (43–44 characters).');
    setError('');
    setStep('confirm');
  };

  const handleConfirm = async () => {
    setIsSubmitting(true);
    setError('');
    try {
      // Wire to real Phantom + @solana/web3.js here:
      // const sig = await withdrawUSDP(recipient, parseFloat(amount));
      const mockSig = '5hRt9' + Math.random().toString(36).slice(2, 12).toUpperCase();
      await new Promise((r) => setTimeout(r, 1200)); // simulate network
      setTxHash(mockSig);
      setStep('done');
    } catch (e) {
      setError(e.message || 'Transaction failed. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBack = () => {
    setError('');
    if (step === 'address') setStep('amount');
    if (step === 'confirm') setStep('address');
  };

  if (!isOpen) return null;

  return (
    <div style={styles.overlay} onClick={handleClose}>
      <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
        <button style={styles.closeBtn} onClick={handleClose}>✕</button>

        <h2 style={styles.title}>
          {mode === 'artist' ? '💸 Withdraw Earnings' : '💸 Withdraw'}
        </h2>

        <div style={styles.stepIndicator}>
          {['amount', 'address', 'confirm'].map((s, i) => (
            <div key={s} style={styles.stepRow}>
              <div
                style={{
                  ...styles.stepDot,
                  background: step === s || step === 'done' || ['amount','address','confirm'].indexOf(step) > i
                    ? '#06b6d4'
                    : '#334155',
                }}
              />
              <span style={styles.stepLabel}>
                {['Amount', 'Address', 'Confirm'][i]}
              </span>
              {i < 2 && <div style={styles.stepLine} />}
            </div>
          ))}
        </div>

        {step === 'amount' && (
          <AmountStep
            balance={balance}
            amount={amount}
            setAmount={setAmount}
            presets={presets}
            gasFee={gasFee}
            netReceive={netReceive}
            error={error}
            onNext={handleAmountNext}
            mode={mode}
          />
        )}

        {step === 'address' && (
          <AddressStep
            recipient={recipient}
            setRecipient={setRecipient}
            addressValid={addressValid}
            error={error}
            onBack={handleBack}
            onNext={handleAddressNext}
          />
        )}

        {step === 'confirm' && (
          <ConfirmStep
            amount={amount}
            recipient={recipient}
            gasFee={gasFee}
            netReceive={netReceive}
            error={error}
            isSubmitting={isSubmitting}
            onBack={handleBack}
            onConfirm={handleConfirm}
          />
        )}

        {step === 'done' && (
          <DoneStep txHash={txHash} amount={amount} onClose={handleClose} />
        )}
      </div>
    </div>
  );
}

function AmountStep({ balance, amount, setAmount, presets, gasFee, netReceive, error, onNext, mode }) {
  return (
    <div style={styles.stepContent}>
      <div style={styles.balanceRow}>
        <span style={styles.label}>Available</span>
        <span style={styles.balanceValue}>${balance.toLocaleString()} USDC</span>
      </div>

      {mode === 'artist' && (
        <p style={styles.proTip}>
          Pro tip: Keep some USDC for DAO voting power.
        </p>
      )}

      <div style={styles.presetRow}>
        {presets.map(({ label, pct }) => (
          <button
            key={label}
            style={styles.presetBtn}
            onClick={() => setAmount((balance * pct).toFixed(2))}
          >
            {label}
          </button>
        ))}
      </div>

      <input
        style={styles.input}
        type="number"
        min="0"
        step="0.01"
        placeholder="Enter USDC amount"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
      />

      {amount && parseFloat(amount) > 0 && (
        <div style={styles.feeBox}>
          <div style={styles.feeRow}>
            <span>Gas fee</span>
            <span>≈ ${gasFee.toFixed(2)}</span>
          </div>
          <div style={{ ...styles.feeRow, fontWeight: 600, color: '#06b6d4' }}>
            <span>You receive</span>
            <span>${netReceive} USDC</span>
          </div>
        </div>
      )}

      {error && <p style={styles.error}>{error}</p>}

      <button style={styles.primaryBtn} onClick={onNext}>
        Next: Set Address →
      </button>
    </div>
  );
}

function AddressStep({ recipient, setRecipient, addressValid, error, onBack, onNext }) {
  return (
    <div style={styles.stepContent}>
      <label style={styles.label}>Recipient Solana Address</label>
      <div style={styles.addressInputWrapper}>
        <input
          style={{
            ...styles.input,
            borderColor: recipient ? (addressValid ? '#22c55e' : '#ef4444') : '#475569',
          }}
          type="text"
          placeholder="Paste Solana wallet address…"
          value={recipient}
          onChange={(e) => setRecipient(e.target.value.trim())}
          spellCheck={false}
        />
        {recipient && (
          <span style={{ ...styles.validationIcon, color: addressValid ? '#22c55e' : '#ef4444' }}>
            {addressValid ? '✓' : '✗'}
          </span>
        )}
      </div>

      <p style={styles.hint}>
        Copy your address from Phantom, Ledger, or your exchange deposit screen. Must be 43–44 characters starting with a letter or number (no 0, O, I, l).
      </p>

      {error && <p style={styles.error}>{error}</p>}

      <div style={styles.buttonRow}>
        <button style={styles.secondaryBtn} onClick={onBack}>← Back</button>
        <button style={styles.primaryBtn} onClick={onNext}>
          Next: Review →
        </button>
      </div>
    </div>
  );
}

function ConfirmStep({ amount, recipient, gasFee, netReceive, error, isSubmitting, onBack, onConfirm }) {
  return (
    <div style={styles.stepContent}>
      <p style={styles.label}>Review your withdrawal</p>

      <div style={styles.reviewBox}>
        <div style={styles.reviewRow}>
          <span>Amount</span>
          <span style={styles.reviewValue}>${parseFloat(amount).toFixed(2)} USDC</span>
        </div>
        <div style={styles.reviewRow}>
          <span>Gas fee</span>
          <span>≈ ${gasFee.toFixed(2)}</span>
        </div>
        <div style={{ ...styles.reviewRow, borderTop: '1px solid #334155', paddingTop: 8, fontWeight: 600 }}>
          <span>Net receive</span>
          <span style={{ color: '#06b6d4' }}>${netReceive} USDC</span>
        </div>
        <div style={{ ...styles.reviewRow, flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
          <span>Recipient</span>
          <span style={styles.addressDisplay}>{recipient}</span>
        </div>
      </div>

      <p style={styles.hint}>
        Clicking "Sign &amp; Send" will open your Phantom wallet for approval. This action cannot be undone.
      </p>

      {error && <p style={styles.error}>{error}</p>}

      <div style={styles.buttonRow}>
        <button style={styles.secondaryBtn} onClick={onBack} disabled={isSubmitting}>
          ← Back
        </button>
        <button
          style={{ ...styles.primaryBtn, opacity: isSubmitting ? 0.6 : 1 }}
          onClick={onConfirm}
          disabled={isSubmitting}
        >
          {isSubmitting ? 'Signing…' : '🔐 Sign & Send'}
        </button>
      </div>
    </div>
  );
}

function DoneStep({ txHash, amount, onClose }) {
  return (
    <div style={{ ...styles.stepContent, alignItems: 'center', textAlign: 'center' }}>
      <div style={styles.successIcon}>✅</div>
      <h3 style={{ color: '#22c55e', marginBottom: 8 }}>Withdrawal Submitted</h3>
      <p style={{ color: '#94a3b8' }}>
        ${parseFloat(amount).toFixed(2)} USDC is on its way to Solana.
      </p>
      <div style={styles.txBox}>
        <span style={styles.label}>Transaction</span>
        <code style={styles.txHash}>{txHash}</code>
      </div>
      <p style={styles.hint}>
        Your transaction history will update once confirmed on-chain (typically &lt;1s on Solana).
      </p>
      <button style={styles.primaryBtn} onClick={onClose}>Done</button>
    </div>
  );
}

const styles = {
  overlay: {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
  },
  modal: {
    background: '#1e293b', borderRadius: 16, padding: 32, width: '100%', maxWidth: 460,
    position: 'relative', color: '#e2e8f0', fontFamily: 'system-ui, sans-serif',
    boxShadow: '0 25px 50px rgba(0,0,0,0.5)',
  },
  closeBtn: {
    position: 'absolute', top: 16, right: 16, background: 'none', border: 'none',
    color: '#94a3b8', fontSize: 18, cursor: 'pointer', padding: 4,
  },
  title: { margin: '0 0 20px', fontSize: 22, fontWeight: 700 },
  stepIndicator: { display: 'flex', alignItems: 'center', marginBottom: 28, gap: 0 },
  stepRow: { display: 'flex', alignItems: 'center', gap: 6 },
  stepDot: { width: 10, height: 10, borderRadius: '50%', flexShrink: 0 },
  stepLabel: { fontSize: 13, color: '#94a3b8', whiteSpace: 'nowrap' },
  stepLine: { width: 20, height: 1, background: '#334155', margin: '0 4px' },
  stepContent: { display: 'flex', flexDirection: 'column', gap: 16 },
  balanceRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' },
  balanceValue: { fontSize: 20, fontWeight: 700, color: '#06b6d4' },
  label: { fontSize: 13, color: '#94a3b8', fontWeight: 500 },
  proTip: { fontSize: 12, color: '#64748b', margin: 0, fontStyle: 'italic' },
  presetRow: { display: 'flex', gap: 8, flexWrap: 'wrap' },
  presetBtn: {
    padding: '6px 14px', borderRadius: 8, border: '1px solid #334155',
    background: '#0f172a', color: '#e2e8f0', cursor: 'pointer', fontSize: 13,
  },
  input: {
    width: '100%', padding: '10px 14px', borderRadius: 10, border: '1px solid #475569',
    background: '#0f172a', color: '#e2e8f0', fontSize: 15, boxSizing: 'border-box',
    outline: 'none',
  },
  feeBox: {
    background: '#0f172a', borderRadius: 10, padding: '12px 16px',
    display: 'flex', flexDirection: 'column', gap: 8,
  },
  feeRow: { display: 'flex', justifyContent: 'space-between', fontSize: 14, color: '#94a3b8' },
  error: { color: '#ef4444', fontSize: 13, margin: 0 },
  primaryBtn: {
    padding: '12px 20px', borderRadius: 10, border: 'none',
    background: '#06b6d4', color: '#0f172a', fontWeight: 700, fontSize: 15,
    cursor: 'pointer', width: '100%',
  },
  secondaryBtn: {
    padding: '12px 20px', borderRadius: 10, border: '1px solid #334155',
    background: 'none', color: '#94a3b8', fontSize: 15, cursor: 'pointer', flex: 1,
  },
  buttonRow: { display: 'flex', gap: 10 },
  addressInputWrapper: { position: 'relative' },
  validationIcon: { position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', fontSize: 16 },
  hint: { fontSize: 12, color: '#64748b', margin: 0, lineHeight: 1.5 },
  reviewBox: {
    background: '#0f172a', borderRadius: 10, padding: '14px 16px',
    display: 'flex', flexDirection: 'column', gap: 12,
  },
  reviewRow: { display: 'flex', justifyContent: 'space-between', fontSize: 14, color: '#94a3b8' },
  reviewValue: { color: '#e2e8f0', fontWeight: 600 },
  addressDisplay: {
    fontFamily: 'monospace', fontSize: 12, color: '#06b6d4',
    wordBreak: 'break-all', background: '#1e293b', padding: '4px 8px', borderRadius: 6,
  },
  successIcon: { fontSize: 48, marginBottom: 8 },
  txBox: { background: '#0f172a', borderRadius: 10, padding: '12px 16px', width: '100%', textAlign: 'left' },
  txHash: { display: 'block', fontFamily: 'monospace', fontSize: 12, color: '#06b6d4', marginTop: 4, wordBreak: 'break-all' },
};

export default WithdrawalModal;
