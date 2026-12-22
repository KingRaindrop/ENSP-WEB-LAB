// 左侧是只为历史调用方保留的名称；新增代码使用右侧。测试和开发期静态检查共享此清单。
export const compatibilityNames = {
  Utils: {
    createEnsPGuid: 'createEnspGuid', isEnsPGuid: 'isEnspGuid',
    validIpv4: 'isValidIpv4', validMask: 'isValidMask', validUnicastIpv4: 'isValidUnicastIpv4',
    validInterfaceAddress: 'isValidInterfaceAddress', activeIpInterface: 'isActiveIpInterface'
  },
  Config: {
    validNatGroupId: 'isValidNatGroupId', validNatGroup: 'isValidNatGroup',
    validNatIp: 'isValidNatIp', validNatAcl: 'isValidNatAcl'
  },
  'Engine.Routing': { routeDisplayable: 'isRouteDisplayable' },
  Graph: { findExistingInterface: 'findInterface', findInterfaceByName: 'ensureInterface', connect: 'addLink' },
  Topology: { connect: 'addLink', paste: 'pasteSelection', remove: 'removeItems' },
  Templates: { build: 'buildTemplate' },
  CLI: { execute: 'executeCommand' },
  'CLI.Registry': { viewAllowed: 'isViewAllowed' },
  'IO.Ensp': {
    enspPortName: 'getEnspPortName', enspPortIndex: 'getEnspPortIndex',
    parseEnsPSettings: 'parseEnspSettings', ensPInterfaceDisplayName: 'getEnspInterfaceDisplayName',
    ensPInterfaceSzType: 'getEnspInterfaceType', ensPDeviceSettings: 'buildEnspDeviceSettings',
    ensPDeviceSlots: 'buildEnspDeviceSlots', buildEnsPTopoXml: 'buildEnspTopologyXml',
    buildEnsPExportPlan: 'buildEnspExportPlan', parseEnsPTopoDocument: 'parseEnspTopologyDocument',
    applyEnsPZipConfigsToCandidate: 'applyEnspZipConfigsToCandidate',
    applyEnsPDeviceConfigsToCandidate: 'applyEnspDeviceConfigsToCandidate'
  },
  lifecycleManager: { requestSwitch: 'requestProjectSwitch' },
  workspace: {
    edited: 'commitProjectEdit', runtimeChanged: 'commitRuntimeChange', replace: 'commitProjectCandidate',
    saveCopy: 'saveProjectCopy', requestSwitch: 'requestProjectSwitch'
  },
  globalThis: {
    exportEnsPFolder: 'exportEnspFolder', ensureEnsPExportIds: 'ensureEnspExportIds', importEnsPZip: 'importEnspZip',
    importEnsPFolder: 'importEnspFolder', applyEnsPZipConfigs: 'applyEnspZipConfigs', applyEnsPDeviceConfigs: 'applyEnspDeviceConfigs',
    findExistingInterface: 'findInterface', findInterfaceByName: 'ensureInterface', routeDisplayable: 'isRouteDisplayable'
  }
};
