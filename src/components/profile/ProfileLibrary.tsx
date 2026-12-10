import { StyleSheet, View } from 'react-native';
import type { IconName } from '../../icons';
import { Heading, Row } from '../ProfileUI';
import { TravelMaterial } from '../TravelUI';

type ProfileLibraryEntry = {
  icon: IconName;
  title: string;
  detail?: string;
  onPress: () => void;
};

export function ProfileLibrary({ title, entries }: { title: string; entries: readonly ProfileLibraryEntry[] }) {
  if (!entries.length) return null;

  return (
    <View style={styles.section}>
      <Heading title={title} />
      <View style={styles.paper}>
        <TravelMaterial radius={25} />
        {entries.map(({ icon, title: name, detail, onPress }, index) => (
          <Row key={icon + ':' + name} icon={icon} title={name} subtitle={detail} last={index === entries.length - 1} onPress={onPress} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 4 },
  paper: { borderRadius: 25, borderCurve: 'continuous', overflow: 'hidden' },
});
