const validatedColor = (color) => (/^#([0-9A-Fa-f]{3}){1,2}$/.test(color) ? color : null);

export default (server, darkMode) => ({
  mode: darkMode ? 'dark' : 'light',
  background: {
    default: darkMode ? '#080c1c' : '#f7f7f4',
    paper: darkMode ? '#11172a' : '#fffdfa',
  },
  text: {
    primary: darkMode ? '#f8f8fb' : '#1b2235',
    secondary: darkMode ? '#b8becd' : '#60687a',
  },
  divider: darkMode ? 'rgba(184, 190, 205, 0.2)' : '#d9dce4',
  primary: {
    main: validatedColor(server?.attributes?.colorPrimary) || (darkMode ? '#63d2a2' : '#087d55'),
    contrastText: darkMode ? '#07150f' : '#ffffff',
  },
  secondary: {
    main: validatedColor(server?.attributes?.colorSecondary) || (darkMode ? '#8b9aff' : '#2338d4'),
    contrastText: darkMode ? '#0a1024' : '#ffffff',
  },
  neutral: {
    main: darkMode ? '#9aa3b8' : '#727b8e',
  },
  geometry: {
    main: '#2338d4',
  },
  alwaysDark: {
    main: '#11172a',
  },
  success: {
    main: darkMode ? '#72dbae' : '#0a744f',
  },
  warning: {
    main: darkMode ? '#ffd24a' : '#a56d00',
  },
  error: {
    main: darkMode ? '#ff8b90' : '#b3131d',
  },
});
