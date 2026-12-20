import { Paper, Typography } from '@mui/material';
import { makeStyles } from 'tss-react/mui';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import VerifiedUserRoundedIcon from '@mui/icons-material/VerifiedUserRounded';
import LogoImage from './LogoImage';

const currentYear = new Date().getFullYear();

const useStyles = makeStyles()((theme) => ({
  root: {
    display: 'grid',
    gridTemplateColumns: 'minmax(380px, 47%) minmax(500px, 53%)',
    minHeight: '100dvh',
    color: theme.palette.text.primary,
    background: theme.palette.background.default,
    [theme.breakpoints.down('md')]: {
      gridTemplateColumns: 'minmax(0, 1fr)',
    },
  },
  brandPanel: {
    position: 'relative',
    display: 'flex',
    minHeight: '100dvh',
    overflow: 'hidden',
    padding: theme.spacing(6),
    color: '#f8f8fb',
    background:
      'radial-gradient(circle at 12% 15%, rgba(19, 184, 255, 0.22), transparent 28rem), radial-gradient(circle at 85% 82%, rgba(8, 124, 255, 0.22), transparent 30rem), linear-gradient(145deg, #061426 0%, #0b2d53 58%, #061426 100%)',
    isolation: 'isolate',
    [theme.breakpoints.down('lg')]: {
      padding: theme.spacing(5),
    },
    [theme.breakpoints.down('md')]: {
      display: 'none',
    },
  },
  brandOrbTop: {
    position: 'absolute',
    zIndex: -1,
    top: -220,
    left: -230,
    width: 520,
    height: 520,
    border: '1px solid rgba(255, 255, 255, 0.12)',
    borderRadius: '50%',
  },
  brandOrbBottom: {
    position: 'absolute',
    zIndex: -1,
    right: -260,
    bottom: -300,
    width: 680,
    height: 680,
    border: '1px solid rgba(255, 255, 255, 0.1)',
    borderRadius: '50%',
  },
  brandInner: {
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: 560,
    margin: '0 auto',
  },
  brandCopy: {
    maxWidth: 500,
    padding: theme.spacing(7, 0),
  },
  eyebrow: {
    display: 'inline-flex',
    alignItems: 'center',
    marginBottom: theme.spacing(2),
    color: '#79d7ff',
    fontSize: '0.8125rem',
    fontWeight: 700,
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
  },
  headline: {
    maxWidth: 480,
    margin: 0,
    color: '#ffffff',
    fontSize: 'clamp(2.5rem, 4vw, 3.5rem)',
    fontWeight: 720,
    letterSpacing: '-0.05em',
    lineHeight: 1.05,
  },
  supporting: {
    maxWidth: 460,
    marginTop: theme.spacing(3),
    color: 'rgba(242, 244, 252, 0.78)',
    fontSize: '1.0625rem',
    lineHeight: 1.65,
  },
  benefits: {
    display: 'grid',
    gap: theme.spacing(1.5),
    marginTop: theme.spacing(4),
  },
  benefit: {
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(1.5),
    color: 'rgba(248, 248, 251, 0.9)',
    fontSize: '0.9375rem',
    fontWeight: 560,
  },
  benefitIcon: {
    color: '#79d7ff',
    fontSize: 20,
  },
  secureNote: {
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(1.25),
    color: 'rgba(235, 238, 249, 0.7)',
    fontSize: '0.8125rem',
    fontWeight: 560,
  },
  secureIcon: {
    fontSize: 18,
  },
  authPane: {
    display: 'grid',
    gridTemplateRows: 'auto minmax(0, 1fr) auto',
    minWidth: 0,
    minHeight: '100dvh',
    padding: theme.spacing(3, 4),
    background:
      theme.palette.mode === 'dark'
        ? 'radial-gradient(circle at 78% 18%, rgba(35, 56, 212, 0.14), transparent 24rem), #080c1c'
        : 'radial-gradient(circle at 78% 18%, rgba(35, 56, 212, 0.06), transparent 24rem), #f7f7f4',
    [theme.breakpoints.down('md')]: {
      padding: theme.spacing(3),
    },
    [theme.breakpoints.down('sm')]: {
      padding: theme.spacing(2),
    },
  },
  toolbar: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 48,
  },
  authContent: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: theme.spacing(5, 2),
    [theme.breakpoints.down('sm')]: {
      alignItems: 'flex-start',
      padding: theme.spacing(3, 0),
    },
    '@media (max-height: 720px)': {
      alignItems: 'flex-start',
      paddingTop: theme.spacing(3),
    },
  },
  card: {
    width: '100%',
    maxWidth: 480,
    padding: theme.spacing(5),
    border: `1px solid ${theme.palette.divider}`,
    borderRadius: 24,
    flex: 1,
    color: theme.palette.text.primary,
    background: theme.palette.background.paper,
    boxShadow:
      theme.palette.mode === 'dark'
        ? '0 24px 70px rgba(0, 0, 0, 0.28)'
        : '0 24px 70px rgba(27, 34, 72, 0.12)',
    animation: 'authCardEnter 420ms cubic-bezier(0.22, 1, 0.36, 1) both',
    '@keyframes authCardEnter': {
      from: {
        opacity: 0,
        transform: 'translateY(12px) scale(0.99)',
      },
      to: {
        opacity: 1,
        transform: 'translateY(0) scale(1)',
      },
    },
    '@media (prefers-reduced-motion: reduce)': {
      animation: 'none',
    },
    [theme.breakpoints.down('sm')]: {
      maxWidth: 440,
      padding: theme.spacing(3),
      borderRadius: 20,
    },
  },
  footer: {
    minHeight: 40,
    color: theme.palette.text.secondary,
    fontSize: '0.75rem',
    textAlign: 'center',
    [theme.breakpoints.down('sm')]: {
      minHeight: 32,
    },
  },
  homeLink: {
    color: theme.palette.text.secondary,
    fontSize: '0.8125rem',
    fontWeight: 650,
    textDecoration: 'none',
    '&:hover': {
      color: '#13b8ff',
    },
  },
}));

const LoginLayout = ({ actions, children }) => {
  const { classes } = useStyles();

  return (
    <main className={classes.root}>
      <aside className={classes.brandPanel} aria-label="SkyPro Tracker overview">
        <span className={classes.brandOrbTop} aria-hidden="true" />
        <span className={classes.brandOrbBottom} aria-hidden="true" />
        <div className={classes.brandInner}>
          <LogoImage />
          <div className={classes.brandCopy}>
            <span className={classes.eyebrow}>Intelligent fleet management</span>
            <Typography component="h2" className={classes.headline}>
              Your fleet. Your control. One intelligent platform.
            </Typography>
            <Typography component="p" className={classes.supporting}>
              The operations workspace behind SkyPro. Sign in to see connected vehicles, review
              activity, and keep your team moving with a clearer picture.
            </Typography>
            <div className={classes.benefits} aria-label="Platform capabilities">
              {[
                'Connected vehicle visibility',
                'Route and activity history',
                'Secure team access',
              ].map((benefit) => (
                <div className={classes.benefit} key={benefit}>
                  <CheckCircleRoundedIcon className={classes.benefitIcon} />
                  <span>{benefit}</span>
                </div>
              ))}
            </div>
          </div>
          <div className={classes.secureNote}>
            <VerifiedUserRoundedIcon className={classes.secureIcon} />
            <span>Encrypted access to your private operations workspace</span>
          </div>
        </div>
      </aside>

      <section className={classes.authPane} aria-label="Account access">
        <header className={classes.toolbar}>
          <a className={classes.homeLink} href="https://skyprotracker.com/">
            ← Back to SkyPro
          </a>
          {actions}
        </header>
        <div className={classes.authContent}>
          <Paper component="section" elevation={0} className={classes.card}>
            {children}
          </Paper>
        </div>
        <footer className={classes.footer}>© {currentYear} SkyPro Solution Inc.</footer>
      </section>
    </main>
  );
};

export default LoginLayout;
