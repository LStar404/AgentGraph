using System;
using System.IO;
using System.Diagnostics;
using System.Windows.Forms;
class Launcher {
  [STAThread]
  static int Main(string[] args) {
    string root=AppDomain.CurrentDomain.BaseDirectory;
    string app=Path.Combine(root,"app");
    bool check=args.Length==1 && args[0]=="--check";
    try {
      string node=Path.Combine(app,"node.exe");
      if(!File.Exists(node)){
        app=Path.GetFullPath(Path.Combine(root,@"..\marketplace\plugins\agentgraph"));
        node=File.ReadAllText(Path.Combine(root,"runtime.txt")).Trim();
      }
      string options=check?"":" --open";
      if(!check && args.Length>0){
        if(args.Length!=1 || !Directory.Exists(args[0])){
          MessageBox.Show("请一次选择一个项目文件夹。","AgentGraph");
          return 2;
        }
        string dir=Path.GetFullPath(args[0]);
        options+=" --folder \""+dir.TrimEnd('\\')+"\\.\"";
      }
      var info=new ProcessStartInfo(node,"launch.mjs"+options);
      info.WorkingDirectory=app;
      info.UseShellExecute=false;
      info.CreateNoWindow=true;
      using (var p=Process.Start(info)){
        if(p.WaitForExit(12000)&&p.ExitCode==0)return 0;
      }
    } catch(Exception) {}
    if(!check) MessageBox.Show("请检查 AgentGraph 是否完整安装，或本机 47321 端口是否被其他程序占用。","AgentGraph",MessageBoxButtons.OK,MessageBoxIcon.Warning);
    return 1;
  }
}
