import { act,createElement } from 'react';
import {create,type ReactTestRenderer} from 'react-test-renderer';
import { AlertBell, AlertOptionsScreen, NotificationCentre, AlertHistory } from '../features/NotificationCentre';
import { ListRow, PrimaryButton } from '../components/common';
import { prepareAlerts, recordSchedule, markResponse, journal,writeJournal } from '../features/alertJournal';
import { defaults } from '../features/alertOptions';
import type { ManagedReminder } from '../services/notifications/NotificationService';

let mockValue:string|null = null;
jest.mock('expo-sqlite',()=>({openDatabaseAsync:jest.fn()}));
jest.mock('expo-sqlite/kv-store',()=>({__esModule:true,default:{
  getItemSync:()=>mockValue,setItemSync:(_:string,value:string)=>{mockValue=value;}
}}));
jest.mock('@react-navigation/native',()=>({useNavigation:()=>({goBack:jest.fn(),addListener:jest.fn(()=>()=>{}),isFocused:()=>false}),useIsFocused:()=>false}));
jest.mock('@expo/vector-icons',()=>({Ionicons:'Ionicons'}));
jest.mock('react-native-safe-area-context',()=>({SafeAreaView:'SafeAreaView'}));
jest.mock('../components/dialogs/AppDialogProvider',()=>({useAppDialog:()=>({confirm:jest.fn(),showDialog:jest.fn()})}));
const mockSettings = { notifications_enabled: 'false', currency: 'PKR' };
jest.mock('../hooks/useAppData',()=>({useAppData:()=>({accounts:[],people:[],settings:mockSettings})}));
const navigation={navigate:jest.fn(),push:jest.fn()};
let view:ReactTestRenderer;
afterEach(async()=>{if(view)await act(async()=>view.unmount());});
test('notification centre links every category to its own page',async()=>{
  await act(async()=>{view=create(createElement(NotificationCentre,{navigation}));});
  const rows=view.root.findAllByType(ListRow).filter(r=>r.props.right?.props?.name==='chevron-forward');
  expect(rows).toHaveLength(9);
  for(const row of rows) await act(async()=>row.props.onPress());
  expect(navigation.push).toHaveBeenCalledTimes(9);
});
test.each(['smart','safety','bills','accounts','budget','people','expenses','backups','weekly'])('opens %s on an empty ledger without requesting permission',async page=>{
  await act(async()=>{view=create(createElement(AlertOptionsScreen,{navigation,route:{params:{page}}}));});
  expect(view.root.findAllByType(PrimaryButton).some(b=>b.props.title==='Save')).toBe(true);
});
test('an upcoming reminder updates an idle Home bell at the scheduled time',async()=>{
  jest.useFakeTimers();
  mockSettings.notifications_enabled='true';
  try{
    writeJournal({read:0,log:[{key:'due',title:'Due',body:'Due',at:Date.now()+1000,sourceId:'due',occurrence:'',panel:'planned'}]});
    await act(async()=>{view=create(createElement(AlertBell,{open:jest.fn()}))});
    const unread=()=>view.root.findAllByProps({accessibilityLabel:'Notifications, unread'}).length;
    expect(unread()).toBe(0);
    await act(async()=>{jest.advanceTimersByTime(1020)});
    expect(unread()).toBeGreaterThan(0);
  }finally{
    mockSettings.notifications_enabled='false';
    await act(async()=>{writeJournal({read:0,log:[]});});
    jest.useRealTimers();
  }
});
test('opening the bell clears the dot without deleting alerts and the list links to notification settings', async () => {
  const now = Date.now();
  const row = { key: 'rent', title: 'Rent', body: 'Due today', at: now - 1, sourceId: 'rent', occurrence: '', panel: 'planned' };
  const pending = { ...row, key: 'later', at: now + 60000 };
  mockSettings.notifications_enabled = 'true';
  try {
    writeJournal({ read: 0, log: [row, pending] });
    const open = jest.fn();
    await act(async () => { view = create(createElement(AlertBell, { open })); });
    await act(async () => view.root.findAllByProps({ accessibilityLabel: 'Notifications, unread' })[0].props.onPress());
    expect(open).toHaveBeenCalledTimes(1);
    expect(view.root.findAllByProps({ accessibilityLabel: 'Notifications, unread' })).toHaveLength(0);
    expect(journal().log).toEqual([row, pending]);
    expect(journal().read).toBeLessThan(pending.at);
    await act(async () => view.update(createElement(AlertHistory, { navigation })));
    expect(view.root.findAllByType(ListRow).map(item => item.props.title)).toEqual(['Rent']);
    await act(async () => view.root.findAllByProps({ accessibilityLabel: 'Notification settings' })[0].props.onPress());
    expect(navigation.navigate).toHaveBeenCalledWith('Notifications');
  } finally {
    mockSettings.notifications_enabled = 'false';
    await act(async () => writeJournal({ log: [], read: 0 }));
  }
});

test('private grouped notification retains separate in-app items and honours history clear',async()=>{
  const reminder={kind:'PLANNED_DUE',key:'bill',sourceId:'one',occurrenceDate:'2026-01-01',triggerAt:new Date(5000),title:'Electricity',body:'Example'} as ManagedReminder;
  const prepared=prepareAlerts([reminder,{...reminder,key:'another',sourceId:'two'}],defaults);
  recordSchedule(prepared,new Set([prepared[0].key]),1000,true,{});
  expect(journal().log).toHaveLength(2);
  markResponse('bill','Opened');
  recordSchedule([],new Set(),6000,true,{});
  expect(journal().log[0].status).toBe('Opened');
  await act(async()=>{view=create(createElement(AlertHistory,{navigation}));});
  expect(view.root.findAllByType(ListRow)).toHaveLength(2);
  await act(async()=>writeJournal({cleared:6000,log:[]}));
  expect(view.root.findAllByType(ListRow)).toHaveLength(0);
});

test('budget switches announce their live on and off state',async()=>{
  await act(async()=>{view=create(createElement(AlertOptionsScreen,{navigation,route:{params:{page:'budget'}}}));});
  const control=()=>view.root.findAllByProps({accessibilityRole:'switch',accessibilityLabel:'Monthly budget'})[0];
  const initial=control().props.accessibilityState.checked;
  expect(typeof initial).toBe('boolean');
  await act(async()=>control().props.onPress());
  expect(control().props.accessibilityState.checked).toBe(!initial);
});
