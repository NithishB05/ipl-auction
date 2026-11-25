export default function Toast({ toast }) {
  const classes = ['toast'];
  if (toast.visible) classes.push('show');
  if (toast.type) classes.push(toast.type);

  return <div className={classes.join(' ')}>{toast.message}</div>;
}
