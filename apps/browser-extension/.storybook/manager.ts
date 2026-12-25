import { addons } from 'storybook/manager-api';

// Match Web's full-height desktop canvas and keep the phone's addon drawer available.
addons.setConfig({ layout: { showPanel: !window.matchMedia('(min-width: 600px)').matches } });
