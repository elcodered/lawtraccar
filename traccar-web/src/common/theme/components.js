export default {
  MuiUseMediaQuery: {
    defaultProps: {
      noSsr: true,
    },
  },
  MuiOutlinedInput: {
    styleOverrides: {
      root: ({ theme }) => ({
        minHeight: '48px',
        borderRadius: '12px',
        backgroundColor: theme.palette.background.paper,
        transition: 'box-shadow 160ms ease, background-color 160ms ease',
        '& .MuiOutlinedInput-notchedOutline': {
          borderColor: theme.palette.mode === 'dark' ? 'rgba(184, 190, 205, 0.44)' : '#aeb3c0',
        },
        '&:hover .MuiOutlinedInput-notchedOutline': {
          borderColor: theme.palette.text.secondary,
        },
        '&.Mui-focused': {
          boxShadow: `0 0 0 3px ${
            theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.16)' : 'rgba(27, 34, 53, 0.12)'
          }`,
        },
        '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
          borderColor: theme.palette.mode === 'dark' ? '#ffffff' : theme.palette.text.primary,
        },
      }),
    },
  },
  MuiInputLabel: {
    styleOverrides: {
      root: ({ theme }) => ({
        '&.Mui-focused': {
          color: theme.palette.mode === 'dark' ? '#ffffff' : theme.palette.text.primary,
        },
      }),
    },
  },
  MuiButton: {
    styleOverrides: {
      root: {
        minHeight: '44px',
        borderRadius: '11px',
        textTransform: 'none',
        transition: 'transform 160ms ease, box-shadow 160ms ease, background-color 160ms ease',
        '&:focus-visible': {
          outline: '3px solid currentColor',
          outlineOffset: '2px',
        },
      },
      contained: {
        boxShadow: 'none',
        '&:hover': {
          transform: 'translateY(-1px)',
        },
      },
      containedPrimary: {
        '&:hover': {
          boxShadow: '0 10px 24px rgba(8, 125, 85, 0.26)',
        },
      },
      containedSecondary: {
        '&:hover': {
          boxShadow: '0 10px 24px rgba(35, 56, 212, 0.22)',
        },
      },
      containedError: {
        '&:hover': {
          boxShadow: '0 10px 24px rgba(179, 19, 29, 0.22)',
        },
      },
      sizeMedium: {
        height: '44px',
      },
    },
  },
  MuiIconButton: {
    styleOverrides: {
      root: {
        '&:focus-visible': {
          outline: '3px solid currentColor',
          outlineOffset: '2px',
        },
      },
    },
  },
  MuiFormControl: {
    defaultProps: {
      size: 'small',
    },
  },
  MuiSnackbar: {
    defaultProps: {
      anchorOrigin: {
        vertical: 'bottom',
        horizontal: 'center',
      },
    },
  },
  MuiTooltip: {
    defaultProps: {
      enterDelay: 500,
      enterNextDelay: 500,
    },
  },
  MuiTableCell: {
    styleOverrides: {
      root: ({ theme }) => ({
        '@media print': {
          color: theme.palette.alwaysDark.main,
        },
      }),
    },
  },
  MuiLink: {
    styleOverrides: {
      root: {
        borderRadius: '4px',
        fontWeight: 600,
        '&:focus-visible': {
          outline: '3px solid currentColor',
          outlineOffset: '3px',
        },
      },
    },
  },
};
