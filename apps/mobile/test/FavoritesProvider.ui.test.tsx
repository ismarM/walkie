import React from 'react';
import { expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { Pressable, Text, View } from 'react-native';
import { FavoritesProvider, useSharedFavorites } from '../src/FavoritesProvider';
import { favoriteStorage } from '../src/favorite-storage';

function Consumer({name}: {name: string}) {
  const favorites = useSharedFavorites();
  return <View testID={name}>
    <Text>{favorites.ids.join(',') || 'none'}</Text>
    <Text>{favorites.busy ? 'busy' : 'ready'}</Text>
    {favorites.error && <Text>{favorites.error}</Text>}
    <Pressable accessibilityRole="button" accessibilityLabel={`toggle ${name}`}
      onPress={() => favorites.toggle('storzic')}><Text>toggle</Text></Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={`retry ${name}`}
      onPress={favorites.retry}><Text>retry</Text></Pressable>
  </View>;
}

test('M2A A4: two consumers share one read and a serialized save/error/retry owner', async () => {
  const read = jest.spyOn(favoriteStorage, 'read').mockResolvedValue(null);
  let rejectWrite!: (error: Error) => void;
  const write = jest.spyOn(favoriteStorage, 'write').mockImplementationOnce(() => new Promise<void>((_resolve, reject) => {rejectWrite = reject;}))
    .mockResolvedValue(undefined);
  try {
    await render(<FavoritesProvider><Consumer name="home" /><Consumer name="details-contract" /></FavoritesProvider>);
    expect(read).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', {name: 'toggle home'}));
    for (const name of ['home', 'details-contract']) {
      expect(within(screen.getByTestId(name)).getByText('busy')).toBeTruthy();
      expect(within(screen.getByTestId(name)).getByText('none')).toBeTruthy();
    }
    await fireEvent.press(screen.getByRole('button', {name: 'toggle details-contract'}));
    expect(write).toHaveBeenCalledTimes(1);
    await act(async () => rejectWrite(new Error('disk unavailable')));
    for (const name of ['home', 'details-contract']) {
      expect(within(screen.getByTestId(name)).getByText('none')).toBeTruthy();
      expect(within(screen.getByTestId(name)).getByText(/Sprememba ni bila shranjena/)).toBeTruthy();
    }
    await fireEvent.press(screen.getByRole('button', {name: 'retry details-contract'}));
    for (const name of ['home', 'details-contract']) expect(within(screen.getByTestId(name)).getByText('storzic')).toBeTruthy();
    expect(write).toHaveBeenCalledTimes(2);
    expect(write.mock.calls[1]).toEqual(write.mock.calls[0]);
    expect(read).toHaveBeenCalledTimes(1);
  } finally {read.mockRestore(); write.mockRestore();}
});
