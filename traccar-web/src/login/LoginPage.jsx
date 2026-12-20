import { useEffect, useRef, useState } from 'react';
import {
  Button,
  Checkbox,
  CircularProgress,
  FormControl,
  FormControlLabel,
  IconButton,
  InputAdornment,
  Link,
  MenuItem,
  Select,
  Snackbar,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import CountryFlag from 'react-country-flag';
import { makeStyles } from 'tss-react/mui';
import CloseIcon from '@mui/icons-material/Close';
import LanguageRoundedIcon from '@mui/icons-material/LanguageRounded';
import LockRoundedIcon from '@mui/icons-material/LockRounded';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import VpnLockIcon from '@mui/icons-material/VpnLock';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { sessionActions } from '../store';
import { useLocalization, useTranslation } from '../common/components/LocalizationProvider';
import LoginLayout from './LoginLayout';
import {
  generateLoginToken,
  handleLoginTokenListeners,
  nativeEnvironment,
  nativePostMessage,
} from '../common/components/NativeInterface';
import LogoImage from './LogoImage';
import { useCatch } from '../reactHelper';

const getRememberedEmail = () => {
  try {
    return JSON.parse(window.localStorage.getItem('loginEmail')) || '';
  } catch {
    return '';
  }
};

const useStyles = makeStyles()((theme) => ({
  actions: {
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(1),
  },
  serverButton: {
    width: 44,
    height: 44,
    color: theme.palette.text.secondary,
  },
  languageControl: {
    minWidth: 142,
    [theme.breakpoints.down('sm')]: {
      minWidth: 132,
    },
  },
  languageSelect: {
    height: 44,
    borderRadius: 11,
    color: theme.palette.text.primary,
    background: theme.palette.background.paper,
    '& .MuiSelect-select': {
      display: 'flex',
      alignItems: 'center',
      gap: theme.spacing(1),
      paddingTop: theme.spacing(1),
      paddingBottom: theme.spacing(1),
    },
  },
  languageValue: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: theme.spacing(1),
  },
  languageIcon: {
    color: theme.palette.text.secondary,
    fontSize: 19,
  },
  flag: {
    display: 'inline-flex',
    width: 19,
    overflow: 'hidden',
    borderRadius: 2,
    lineHeight: 1,
  },
  container: {
    width: '100%',
  },
  mobileBrand: {
    display: 'none',
    marginBottom: theme.spacing(4),
    padding: theme.spacing(1.5, 2),
    borderRadius: 14,
    background: '#061426',
    [theme.breakpoints.down('md')]: {
      display: 'flex',
    },
    [theme.breakpoints.down('sm')]: {
      marginBottom: theme.spacing(3),
    },
  },
  header: {
    marginBottom: theme.spacing(4),
    [theme.breakpoints.down('sm')]: {
      marginBottom: theme.spacing(3),
    },
  },
  kicker: {
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(0.75),
    marginBottom: theme.spacing(1.5),
    color: '#087cff',
    fontSize: '0.75rem',
    fontWeight: 750,
    letterSpacing: '0.09em',
    textTransform: 'uppercase',
  },
  kickerIcon: {
    fontSize: 16,
  },
  title: {
    margin: 0,
    color: theme.palette.text.primary,
    fontSize: '2.125rem',
    fontWeight: 720,
    letterSpacing: '-0.045em',
    lineHeight: 1.15,
    [theme.breakpoints.down('sm')]: {
      fontSize: '1.875rem',
    },
  },
  subtitle: {
    maxWidth: 360,
    marginTop: theme.spacing(1.25),
    color: theme.palette.text.secondary,
    fontSize: '0.9375rem',
    lineHeight: 1.6,
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(2.25),
  },
  errorMessage: {
    marginTop: theme.spacing(-0.75),
    color: theme.palette.error.main,
    fontSize: '0.8125rem',
    fontWeight: 580,
  },
  utilityRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing(2),
    marginTop: theme.spacing(-0.5),
    [theme.breakpoints.down('sm')]: {
      alignItems: 'flex-start',
    },
  },
  rememberControl: {
    margin: 0,
    color: theme.palette.text.secondary,
    '& .MuiFormControlLabel-label': {
      fontSize: '0.875rem',
      fontWeight: 520,
    },
  },
  forgotLink: {
    flex: '0 0 auto',
    fontSize: '0.875rem',
    textDecoration: 'none',
  },
  submitButton: {
    position: 'relative',
    height: 50,
    marginTop: theme.spacing(0.5),
    color: '#ffffff',
    background: '#0066d9',
    '&:hover': {
      background: '#0756b3',
    },
    '&.Mui-disabled': {
      color: theme.palette.mode === 'dark' ? 'rgba(248, 248, 251, 0.38)' : '#687083',
      background: theme.palette.mode === 'dark' ? 'rgba(184, 190, 205, 0.12)' : '#e2e4e9',
    },
  },
  buttonProgress: {
    color: 'currentColor',
  },
  links: {
    display: 'flex',
    justifyContent: 'center',
    gap: theme.spacing(2),
    marginTop: theme.spacing(2),
    fontSize: '0.875rem',
  },
}));

const LoginPage = () => {
  const { classes } = useStyles();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const t = useTranslation();

  const { languages, language, setLocalLanguage } = useLocalization();
  const languageList = Object.entries(languages).map(([code, value]) => ({
    code,
    country: value.country,
    name: value.name,
  }));

  const rememberedEmail = getRememberedEmail();
  const [email, setEmail] = useState(rememberedEmail);
  const [rememberEmail, setRememberEmail] = useState(Boolean(rememberedEmail));
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [failed, setFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showServerTooltip, setShowServerTooltip] = useState(false);

  const registrationEnabled = useSelector((state) => state.session.server.registration);
  const languageEnabled = useSelector((state) => {
    const attributes = state.session.server.attributes;
    return !attributes.language && !attributes['ui.disableLoginLanguage'];
  });
  const changeEnabled = useSelector((state) => !state.session.server.attributes.disableChange);
  const emailEnabled = useSelector((state) => state.session.server.emailEnabled);
  const openIdEnabled = useSelector((state) => state.session.server.openIdEnabled);
  const openIdForced = useSelector(
    (state) => state.session.server.openIdEnabled && state.session.server.openIdForce,
  );
  const [codeEnabled, setCodeEnabled] = useState(false);

  const [announcementShown, setAnnouncementShown] = useState(false);
  const announcement = useSelector((state) => state.session.server.announcement);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/session')
      .then(async (response) => {
        if (!response.ok) return;
        const user = await response.json();
        if (cancelled) return;
        dispatch(sessionActions.updateUser(user));
        navigate('/', { replace: true });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [dispatch, navigate]);

  useEffect(() => {
    if (rememberEmail && email) {
      window.localStorage.setItem('loginEmail', JSON.stringify(email));
    } else {
      window.localStorage.removeItem('loginEmail');
    }
  }, [email, rememberEmail]);

  const handlePasswordLogin = async (event) => {
    event.preventDefault();
    if (!email || !password || (codeEnabled && !code) || submitting) {
      return;
    }

    setFailed(false);
    setSubmitting(true);
    try {
      setFailed(false);
      const query = `email=${encodeURIComponent(email)}&password=${encodeURIComponent(password)}`;
      const response = await fetch('api/session', {
        method: 'POST',
        body: new URLSearchParams(code.length ? `${query}&code=${code}` : query),
      });
      if (response.ok) {
        const user = await response.json();
        generateLoginToken();
        dispatch(sessionActions.updateUser(user));
        const target = window.sessionStorage.getItem('postLogin') || '/';
        window.sessionStorage.removeItem('postLogin');
        navigate(target, { replace: true });
      } else if (response.status === 401 && response.headers.get('WWW-Authenticate') === 'TOTP') {
        setCodeEnabled(true);
      } else if (response.status === 401) {
        setFailed(true);
      } else {
        throw Error(await response.text());
      }
    } catch {
      setFailed(true);
      setPassword('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTokenLogin = useCatch(async (token) => {
    const response = await fetch(`api/session?token=${encodeURIComponent(token)}`);
    if (response.ok) {
      const user = await response.json();
      dispatch(sessionActions.updateUser(user));
      navigate('/');
    } else if (response.status === 401) {
      nativePostMessage('logout');
    }
  });

  const handleTokenLoginRef = useRef(handleTokenLogin);
  handleTokenLoginRef.current = handleTokenLogin;

  const handleOpenIdLogin = () => {
    document.location = 'api/session/openid/auth';
  };

  useEffect(() => nativePostMessage('authentication'), []);

  useEffect(() => {
    const listener = (token) => handleTokenLoginRef.current(token);
    handleLoginTokenListeners.add(listener);
    return () => handleLoginTokenListeners.delete(listener);
  }, []);

  useEffect(() => {
    if (window.localStorage.getItem('hostname') !== window.location.hostname) {
      window.localStorage.setItem('hostname', window.location.hostname);
      setShowServerTooltip(true);
    }
  }, []);

  const selectedLanguage = languageList.find((item) => item.code === language);

  const actions = (
    <div className={classes.actions}>
      {nativeEnvironment && changeEnabled && (
        <Tooltip
          title={`${t('settingsServer')}: ${window.location.hostname}`}
          open={showServerTooltip}
          arrow
        >
          <IconButton
            className={classes.serverButton}
            aria-label={t('settingsServer')}
            onClick={() => navigate('/change-server')}
          >
            <VpnLockIcon />
          </IconButton>
        </Tooltip>
      )}
      {languageEnabled && (
        <FormControl className={classes.languageControl}>
          <Select
            className={classes.languageSelect}
            value={language}
            onChange={(event) => setLocalLanguage(event.target.value)}
            inputProps={{ 'aria-label': t('loginLanguage') }}
            renderValue={() => (
              <span className={classes.languageValue}>
                <LanguageRoundedIcon className={classes.languageIcon} aria-hidden="true" />
                <span>{selectedLanguage?.name}</span>
              </span>
            )}
          >
            {languageList.map((item) => (
              <MenuItem key={item.code} value={item.code}>
                <span className={classes.flag}>
                  <CountryFlag countryCode={item.country} svg aria-hidden="true" />
                </span>
                {item.name}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      )}
    </div>
  );

  return (
    <LoginLayout actions={actions}>
      <div className={classes.container}>
        <div className={classes.mobileBrand}>
          <LogoImage />
        </div>

        <header className={classes.header}>
          <div className={classes.kicker}>
            <LockRoundedIcon className={classes.kickerIcon} aria-hidden="true" />
            Secure account access
          </div>
          <Typography component="h1" className={classes.title}>
            Welcome back
          </Typography>
          <Typography component="p" className={classes.subtitle}>
            Sign in to monitor your fleet, review activity, and keep operations moving.
          </Typography>
        </header>

        {!openIdForced && (
          <form className={classes.form} onSubmit={handlePasswordLogin} noValidate>
            <TextField
              required
              fullWidth
              error={failed}
              label={t('userEmail')}
              name="email"
              type="email"
              value={email}
              autoComplete="email"
              autoFocus={!email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <TextField
              required
              fullWidth
              error={failed}
              label={t('userPassword')}
              name="password"
              value={password}
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              autoFocus={Boolean(email)}
              onChange={(event) => setPassword(event.target.value)}
              slotProps={{
                input: {
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword((current) => !current)}
                        edge="end"
                        size="small"
                      >
                        {showPassword ? <VisibilityOffIcon /> : <VisibilityIcon />}
                      </IconButton>
                    </InputAdornment>
                  ),
                },
              }}
            />
            {codeEnabled && (
              <TextField
                required
                fullWidth
                error={failed}
                label={t('loginTotpCode')}
                name="code"
                value={code}
                type="text"
                autoComplete="one-time-code"
                onChange={(event) => setCode(event.target.value)}
                slotProps={{
                  htmlInput: {
                    inputMode: 'numeric',
                    pattern: '[0-9]*',
                  },
                }}
              />
            )}

            {failed && (
              <div className={classes.errorMessage} role="alert" aria-live="polite">
                {t('loginFailed')}
              </div>
            )}

            <div className={classes.utilityRow}>
              <FormControlLabel
                className={classes.rememberControl}
                control={
                  <Checkbox
                    checked={rememberEmail}
                    onChange={(event) => setRememberEmail(event.target.checked)}
                    size="small"
                  />
                }
                label="Remember email"
              />
              {emailEnabled && (
                <Link className={classes.forgotLink} component={RouterLink} to="/reset-password">
                  Forgot password?
                </Link>
              )}
            </div>

            <Button
              className={classes.submitButton}
              type="submit"
              variant="contained"
              color="primary"
              disabled={!email || !password || (codeEnabled && !code) || submitting}
              fullWidth
            >
              {submitting ? (
                <CircularProgress className={classes.buttonProgress} size={20} />
              ) : language === 'en' ? (
                'Sign in'
              ) : (
                t('loginLogin')
              )}
            </Button>
          </form>
        )}

        {openIdEnabled && (
          <Button
            className={classes.submitButton}
            onClick={handleOpenIdLogin}
            variant="contained"
            color="primary"
            fullWidth
          >
            {t('loginOpenId')}
          </Button>
        )}

        {(registrationEnabled || emailEnabled) && (
          <div className={classes.links}>
            {registrationEnabled && (
              <Link component={RouterLink} to="/register">
                {t('loginRegister')}
              </Link>
            )}
            {emailEnabled && (
              <Link component={RouterLink} to="/reset-password">
                {t('loginReset')}
              </Link>
            )}
          </div>
        )}
      </div>

      <Snackbar
        open={Boolean(announcement) && !announcementShown}
        message={announcement}
        action={
          <IconButton
            size="small"
            color="inherit"
            aria-label="Close announcement"
            onClick={() => setAnnouncementShown(true)}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        }
      />
    </LoginLayout>
  );
};

export default LoginPage;
