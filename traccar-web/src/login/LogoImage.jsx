import { makeStyles } from 'tss-react/mui';

const useStyles = makeStyles()((theme) => ({
  brand: {
    display: 'inline-flex',
    alignItems: 'center',
    width: 'min(100%, 340px)',
    [theme.breakpoints.down('sm')]: {
      width: 'min(100%, 250px)',
    },
  },
  logo: {
    display: 'block',
    width: '100%',
    height: 'auto',
    objectFit: 'contain',
  },
}));

const LogoImage = () => {
  const { classes } = useStyles();

  return (
    <div className={classes.brand} aria-label="SkyPro Solution Inc.">
      <img className={classes.logo} src="/landingpagelogo.png" alt="SkyPro Solution Inc." />
    </div>
  );
};

export default LogoImage;
