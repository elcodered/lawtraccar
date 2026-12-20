import { useEffect, useState } from 'react';
import { useManager } from '../common/util/permissions';
import fetchOrThrow from '../common/util/fetchOrThrow';

const useActiveRouteAuthorizations = () => {
  const manager = useManager();
  const [approvals, setApprovals] = useState({});

  useEffect(() => {
    if (!manager) return undefined;

    let disposed = false;
    const refresh = async () => {
      try {
        const response = await fetchOrThrow('api/route-authorizations/active');
        const items = await response.json();
        if (!disposed) {
          setApprovals(Object.fromEntries(items.map((item) => [item.deviceId, item])));
        }
      } catch {
        if (!disposed) setApprovals({});
      }
    };

    refresh();
    const timer = setInterval(refresh, 30000);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [manager]);

  return approvals;
};

export default useActiveRouteAuthorizations;
