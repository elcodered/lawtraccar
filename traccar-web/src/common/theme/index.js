import { useMemo } from 'react';
import { createTheme } from '@mui/material/styles';
import palette from './palette';
import dimensions from './dimensions';
import components from './components';

export default (server, darkMode, direction) =>
  useMemo(
    () =>
      createTheme({
        typography: {
          fontFamily:
            'Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          h1: {
            fontSize: '3.5rem',
            fontWeight: 720,
            letterSpacing: '-0.05em',
            lineHeight: 1.08,
          },
          h2: {
            fontSize: '2rem',
            fontWeight: 700,
            letterSpacing: '-0.035em',
            lineHeight: 1.2,
          },
          h3: {
            fontSize: '1.25rem',
            fontWeight: 680,
            letterSpacing: '-0.02em',
            lineHeight: 1.3,
          },
          body1: {
            fontSize: '1rem',
            lineHeight: 1.55,
          },
          body2: {
            fontSize: '0.875rem',
            lineHeight: 1.5,
          },
          caption: {
            fontSize: '0.875rem',
            lineHeight: 1.4,
          },
          button: {
            fontSize: '1rem',
            fontWeight: 650,
            letterSpacing: '-0.01em',
            lineHeight: 1.25,
            textTransform: 'none',
          },
        },
        palette: palette(server, darkMode),
        direction,
        dimensions,
        shape: {
          borderRadius: 12,
        },
        components,
      }),
    [server, darkMode, direction],
  );
