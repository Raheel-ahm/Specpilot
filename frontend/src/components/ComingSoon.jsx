import { useParams } from 'react-router-dom';
import { NAV } from './ProjectLayout';
import { Card, EmptyState, PageHeader } from './ui';

export default function ComingSoon() {
  const { module } = useParams();
  const item = NAV.flatMap((g) => g.items).find((i) => i.to === module);
  return (
    <>
      <PageHeader title={item?.label || 'Module'} description={item ? `Module ${item.code}` : undefined} />
      <Card>
        <EmptyState
          icon={item?.icon || 'lock'}
          title="Planned for a later milestone"
          description="This module is not part of the 30% submission. It will use the approved requirements from the Review step."
        />
      </Card>
    </>
  );
}
