import { CaretRightFilled, PauseOutlined } from '@ant-design/icons';
import { Button, Collapse, List, Typography } from 'antd';
import { useTranslation } from 'react-i18next';
import { formatClock } from '../../lib/time';
import { useEditor } from '../../state/editor';
import { usePlayback } from '../../state/playback';
import { chainLength, removedGroups } from '../../state/tracks';

export function RemovedTracks() {
  const { t } = useTranslation();
  const tracks = useEditor((s) => s.tracks);
  const restore = useEditor((s) => s.restore);
  const playback = usePlayback();
  const removed = removedGroups(tracks);
  if (removed.length === 0) return null;

  return (
    <Collapse
      className="removed-tracks"
      ghost
      items={[
        {
          key: 'removed',
          label: t('editor.removedTitle', { count: removed.length }),
          children: (
            <List
              dataSource={removed}
              renderItem={(group) => {
                const r = group[0]!;
                const playing = playback.playing && playback.trackId === r.id;
                const range = group.map((g) => `${formatClock(g.start)}–${formatClock(g.end)}`).join(' + ');
                return (
                  <List.Item
                    actions={[
                      <Button key="restore" size="small" onClick={() => restore(r.id)}>
                        {t('editor.restore')}
                      </Button>,
                    ]}
                  >
                    <Button
                      shape="circle"
                      size="small"
                      icon={playing ? <PauseOutlined /> : <CaretRightFilled />}
                      aria-label={playing ? t('editor.pause', { track: range }) : t('editor.play', { track: range })}
                      onClick={() => playback.toggle(r.id)}
                    />
                    <Typography.Text className="removed-range">{range}</Typography.Text>
                    <Typography.Text type="secondary">
                      {t(
                        r.removed === 'short'
                          ? 'editor.reasonShort'
                          : group.length > 1
                            ? 'editor.reasonJoin'
                            : 'editor.reasonUser',
                        {
                          duration: formatClock(chainLength(group)),
                        },
                      )}
                    </Typography.Text>
                  </List.Item>
                );
              }}
            />
          ),
        },
      ]}
    />
  );
}
