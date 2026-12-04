import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, MessageSquareText } from 'lucide-react';
import { Button, Card, Form } from 'react-bootstrap';
import { API_BASE_URL, request } from './api';

const AUTH_URL = `${API_BASE_URL}/auth`;
const RESEND_SECONDS = 30;
// Codes the backend sends are this long. The form submits itself as soon as this many digits are in.
// Change it (or set VITE_OTP_LENGTH) if the SMS provider sends longer codes; the backend accepts 4–8 digits.
const OTP_LENGTH = Number(import.meta.env.VITE_OTP_LENGTH ?? 4);

/**
 * Two-step sign-in: enter a mobile number, then the one-time code sent to it. Existing accounts are
 * signed in; new numbers are asked for a name and an account is created.
 *
 * `compact` renders the form without its own card so it can sit inside another form (e.g. ordering).
 * `actionLabel(newUser)` overrides the final button text.
 */
export default function OtpSignIn({ notice, onSignedIn, compact = false, actionLabel, idPrefix = 'signin' }) {
  const [challenge, setChallenge] = useState(null);
  const [mobileNumber, setMobileNumber] = useState('');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const otpInput = useRef(null);
  const verifyForm = useRef(null);

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const timer = window.setTimeout(() => setResendIn((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  useEffect(() => {
    if (challenge) otpInput.current?.focus();
  }, [challenge]);

  // Submit as soon as the full code is entered or pasted. A new user still needs to type a name first,
  // so in that case move to the name field instead.
  useEffect(() => {
    const form = verifyForm.current;
    if (!form || otp.length !== OTP_LENGTH) return;
    if (form.checkValidity()) form.requestSubmit();
    else form.querySelector(':invalid:not(fieldset)')?.focus();
  }, [otp]);

  function pasteCode(event) {
    const digits = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 8);
    if (!digits) return;
    event.preventDefault();
    setOtp(digits);
  }

  async function sendCode(number) {
    setBusy(true);
    setError('');
    try {
      const result = await request(`${AUTH_URL}/otp`, {
        method: 'POST',
        body: { mobileNumber: number.trim() },
        fallback: 'Could not send the code. Try again.',
        errors: { 400: 'Enter a valid mobile number.' },
      });
      setChallenge(result);
      setOtp('');
      setResendIn(RESEND_SECONDS);
    } catch (sendError) {
      setError(sendError.message);
    } finally {
      setBusy(false);
    }
  }

  async function verify(event) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const body = { mobileNumber: challenge.mobileNumber, otp };
    if (challenge.newUser) body.displayName = form.get('displayName').trim();

    setBusy(true);
    setError('');
    try {
      const session = await request(`${AUTH_URL}/otp/verify`, {
        method: 'POST',
        body,
        fallback: 'Could not sign you in. Try again.',
        errors: {
          400: challenge.newUser ? 'Enter your name and the code you received.' : 'Enter the code you received.',
          401: 'That code is incorrect or has expired. Check it or send a new one.',
        },
      });
      await onSignedIn(session, form.get('remember') === 'on', challenge.newUser);
    } catch (verifyError) {
      setError(verifyError.message);
      setOtp('');
      otpInput.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  const Wrapper = compact ? 'div' : Card;
  return (
    <Wrapper className={compact ? 'otp-compact' : 'auth-panel'}>
      {!challenge ? (
        <Form onSubmit={(event) => { event.preventDefault(); sendCode(mobileNumber); }}>
          <Form.Group controlId={`${idPrefix}-mobile`}>
            <Form.Label>Mobile number</Form.Label>
            <Form.Control type="tel" inputMode="tel" autoComplete="tel" minLength="7" maxLength="32" required autoFocus={!compact}
              placeholder="e.g. 087 123 4567" value={mobileNumber} onChange={(event) => setMobileNumber(event.target.value)} />
          </Form.Group>
          <p className="field-hint">
            We’ll text you a one-time code{compact ? ' to confirm your number' : ''}. New here? We’ll create your account.
          </p>
          {(error || notice) && <p className="form-error" role="alert">{error || notice}</p>}
          <Button className="w-100" type="submit" disabled={busy}>
            {busy ? 'Sending code…' : <><MessageSquareText size={18} aria-hidden="true" /> Send code</>}
          </Button>
        </Form>
      ) : (
        <Form ref={verifyForm} onSubmit={verify}>
          <Button variant="link" className="otp-back" onClick={() => { setChallenge(null); setError(''); }}>
            <ArrowLeft size={16} aria-hidden="true" /> Change number
          </Button>
          <p className="otp-sent" role="status">
            Enter the code sent to <strong>{challenge.mobileNumber}</strong>.
          </p>
          <Form.Group controlId={`${idPrefix}-otp`}>
            <Form.Label>One-time code</Form.Label>
            <Form.Control ref={otpInput} className="otp-input" name="otp" inputMode="numeric" autoComplete="one-time-code"
              pattern="[0-9]{4,8}" minLength="4" maxLength="8" required value={otp}
              onChange={(event) => setOtp(event.target.value.replace(/\D/g, ''))} onPaste={pasteCode} />
          </Form.Group>
          {import.meta.env.DEV && <p className="field-hint">Testing: the code is 1111.</p>}
          {challenge.newUser && (
            <Form.Group controlId={`${idPrefix}-name`}>
              <Form.Label>Your name</Form.Label>
              <Form.Control name="displayName" maxLength="70" autoComplete="name" required />
              <Form.Text>Cooks and neighbours will see this name.</Form.Text>
            </Form.Group>
          )}
          <Form.Check id={`${idPrefix}-remember`} className="remember-session" name="remember" label="Keep me signed in on this device" />
          {error && <p className="form-error" role="alert">{error}</p>}
          <Button className="w-100" type="submit" disabled={busy || otp.length < 4}>
            {busy ? 'Checking…' : actionLabel ? actionLabel(challenge.newUser) : challenge.newUser ? 'Create account' : 'Sign in'}
          </Button>
          <Button variant="link" className="otp-resend" disabled={busy || resendIn > 0} onClick={() => sendCode(challenge.mobileNumber)}>
            {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}
          </Button>
        </Form>
      )}
    </Wrapper>
  );
}
