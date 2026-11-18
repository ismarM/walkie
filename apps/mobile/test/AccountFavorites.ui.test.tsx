import {test,expect,jest} from '@jest/globals';
import {accountFavoriteStorage,favoriteStorage} from '../src/favorite-storage';
const mockFiles = new Map<string,string>();
jest.mock('expo-file-system',()=>({
 Paths:{document:'documents'},
 File:class {
  key:string;
  constructor(_: unknown,key:string){this.key=key;}
  get exists(){return mockFiles.has(this.key);}
  get size(){return mockFiles.get(this.key)?.length ?? 0;}
  async text(){return mockFiles.get(this.key)!;}
  async write(value:string){mockFiles.set(this.key,value);}
 },
}));
test('accounts cannot read each other or inherit legacy favorites; legacy data is preserved',async()=>{
 await favoriteStorage.write('legacy');
 const a=accountFavoriteStorage('user/a'), b=accountFavoriteStorage('user-b');
 expect(await a.read()).toBeNull();
 await a.write('account-a');
 expect(await b.read()).toBeNull();
 expect(await accountFavoriteStorage('user/a').read()).toBe('account-a');
 expect(await favoriteStorage.read()).toBe('legacy');
});
